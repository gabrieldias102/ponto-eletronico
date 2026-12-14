import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { daysInRange, effectivePunches } from "@/lib/adjustments";
import {
  attributePunches,
  bankStatus,
  calculateMonth,
  creditExpiry,
  summarize,
  type CalcSettings,
  type DayInput,
  type MonthResult,
} from "@/lib/calc";
import { addDays, toIntervals } from "@/lib/schedule";
import { dateKey, monthKey, parseDayKey, parseMonthKey } from "@/lib/time";
import { audit } from "@/server/audit";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { DomainError } from "@/server/errors";
import { getOrganization } from "@/server/organization";
import { expectedDays } from "@/server/schedules";

export function calcSettingsOf(org: CalcSettings): CalcSettings {
  return {
    tolerancePerPunchMinutes: org.tolerancePerPunchMinutes,
    toleranceDailyMinutes: org.toleranceDailyMinutes,
    overtimeWeekdayPercent: org.overtimeWeekdayPercent,
    overtimeRestDayPercent: org.overtimeRestDayPercent,
  };
}

function lastDayOf(month: string) {
  const { end } = parseMonthKey(month)!;
  return dateKey(new Date(end.getTime() - 1));
}

export async function getPeriod(month: string) {
  return db.payPeriod.findUnique({ where: { month } });
}

export async function isMonthClosed(month: string) {
  return (await getPeriod(month))?.status === "CLOSED";
}

/** Erro de domínio se algum dia do intervalo cair em mês fechado. */
export async function assertDaysOpen(firstDay: string, lastDay: string) {
  const months = [...new Set(daysInRange(firstDay, lastDay).map((d) => d.slice(0, 7)))];
  const closed = await db.payPeriod.findMany({ where: { month: { in: months }, status: "CLOSED" } });
  if (closed.length > 0) {
    throw new DomainError(`O mês ${closed[0].month.split("-").reverse().join("/")} já foi fechado. Fale com o RH.`);
  }
}

export type MonthCalculation = MonthResult & { month: string; closed: boolean; calculatedAt: string };

/**
 * Calcula o mês do funcionário com marcações efetivas (ajustes aprovados), abonos, jornadas e feriados.
 * Mês fechado devolve os totais congelados no fechamento. No mês atual, calcula até hoje; o dia de hoje
 * fica "em andamento" até o fim da jornada prevista (não gera falta nem horas a menos).
 */
export async function monthFor(userId: string, month: string, now = new Date()): Promise<MonthCalculation> {
  const period = await getPeriod(month);
  if (period?.status === "CLOSED") {
    const frozen = await db.monthlySummary.findUnique({ where: { periodId_userId: { periodId: period.id, userId } } });
    if (frozen) return { ...(frozen.data as unknown as MonthResult), month, closed: true, calculatedAt: frozen.createdAt.toISOString() };
  }
  return { ...(await calculateLive(userId, month, now)), month, closed: false, calculatedAt: now.toISOString() };
}

async function calculateLive(userId: string, month: string, now: Date): Promise<MonthResult> {
  const today = dateKey(now);
  const firstDay = `${month}-01`;
  const lastDay = [lastDayOf(month), today].sort()[0];
  if (firstDay > today) return { days: [], summary: summarize([]) };

  // Um dia antes (turno noturno e descanso entre jornadas) e um depois (saída do turno noturno).
  const rangeStart = parseDayKey(addDays(firstDay, -1))!.start;
  const rangeEnd = parseDayKey(addDays(lastDay, 1))!.end;
  const dates = daysInRange(addDays(firstDay, -1), lastDay);

  const [organization, expected, entries, adjustments] = await Promise.all([
    getOrganization(),
    expectedDays(userId, dates),
    db.timeEntry.findMany({
      where: { userId, punchedAt: { gte: rangeStart, lt: rangeEnd } },
      select: { id: true, punchedAt: true },
    }),
    db.adjustmentRequest.findMany({
      where: {
        userId,
        status: "APPROVED",
        OR: [
          { requestedAt: { gte: rangeStart, lt: rangeEnd } },
          { type: "ABSENCE", date: { lte: lastDay }, endDate: { gte: addDays(firstDay, -1) } },
        ],
      },
      select: { id: true, type: true, requestedAt: true, timeEntryId: true, date: true, endDate: true, absenceStart: true, absenceEnd: true },
    }),
  ]);

  const punches = effectivePunches(entries, adjustments)
    .filter((p) => p.kind === "adjustment" || !p.superseded)
    .map((p) => p.at);

  const inputs: DayInput[] = expected.map((e) => {
    const absences = adjustments.filter((a) => a.type === "ABSENCE" && a.date <= e.date && (a.endDate ?? a.date) >= e.date);
    return {
      date: e.date,
      periods: e.periods,
      holiday: e.holiday !== null,
      unscheduled: e.schedule === null,
      absence: {
        full: absences.some((a) => !a.absenceStart),
        windows: absences.filter((a) => a.absenceStart && a.absenceEnd).map((a) => ({ start: a.absenceStart!, end: a.absenceEnd! })),
      },
    };
  });

  const byDay = attributePunches(punches, inputs);
  const previous = byDay.get(inputs[0].date) ?? [];
  const result = calculateMonth(inputs.slice(1), byDay, calcSettingsOf(organization), previous.at(-1) ?? null);

  // Hoje, antes do fim da jornada: não conta como falta nem horas a menos.
  const todayResult = result.days.find((d) => d.date === today);
  const todayInput = inputs.find((d) => d.date === today);
  if (todayResult && todayInput) {
    const ends = toIntervals(today, todayInput.periods).map((i) => i.end.getTime());
    const shiftOver = ends.length > 0 && now.getTime() >= Math.max(...ends);
    if (!shiftOver) {
      todayResult.inProgress = true;
      todayResult.missingMinutes = 0;
      todayResult.lateMinutes = 0;
      todayResult.earlyLeaveMinutes = 0;
      todayResult.balanceMinutes = Math.max(0, todayResult.balanceMinutes);
      todayResult.warnings = todayResult.warnings.filter((w) => w !== "UNEXCUSED_ABSENCE" && w !== "ODD_PUNCHES");
    }
  }
  return { days: result.days, summary: summarize(result.days) };
}

// ---------------------------------------------------------------------------
// Banco de horas
// ---------------------------------------------------------------------------

export async function hourBankFor(userId: string, today = dateKey(new Date())) {
  const entries = await db.hourBankEntry.findMany({ where: { userId }, orderBy: { month: "asc" } });
  return { ...bankStatus(entries, today), entries };
}

// ---------------------------------------------------------------------------
// Fechamento
// ---------------------------------------------------------------------------

/** Quem entra no fechamento: quem bate ponto e estava ativo ou teve marcações/jornada no mês. */
async function usersForMonth(month: string) {
  const { start, end } = parseMonthKey(month)!;
  return db.user.findMany({
    where: {
      role: { not: "ADMIN" },
      OR: [
        { active: true },
        { timeEntries: { some: { punchedAt: { gte: start, lt: end } } } },
      ],
    },
    select: { id: true, name: true, department: { select: { name: true } }, active: true },
    orderBy: { name: "asc" },
  });
}

/** Visão do fechamento: totais de cada funcionário (congelados se o mês estiver fechado). */
export async function closingOverview(month: string) {
  const [users, period, pending] = await Promise.all([
    usersForMonth(month),
    getPeriod(month),
    db.adjustmentRequest.count({
      where: { status: { in: ["PENDING_MANAGER", "PENDING_HR"] }, date: { gte: `${month}-01`, lte: lastDayOf(month) } },
    }),
  ]);
  const rows = await Promise.all(users.map(async (u) => ({ user: u, calc: await monthFor(u.id, month) })));
  return { period, pendingAdjustments: pending, rows };
}

export async function closeMonth(actor: CurrentUser, month: string) {
  if (!parseMonthKey(month)) throw new DomainError("Mês inválido.");
  if (month >= monthKey(new Date())) throw new DomainError("Só é possível fechar meses que já terminaram.");
  if (await isMonthClosed(month)) throw new DomainError("Este mês já está fechado.");

  const pending = await db.adjustmentRequest.count({
    where: { status: { in: ["PENDING_MANAGER", "PENDING_HR"] }, date: { gte: `${month}-01`, lte: lastDayOf(month) } },
  });
  if (pending > 0) throw new DomainError(`Há ${pending} ajuste(s) pendente(s) neste mês. Decida-os antes de fechar.`);

  const organization = await getOrganization();
  const users = await usersForMonth(month);
  const results = await Promise.all(users.map(async (u) => ({ userId: u.id, result: await calculateLive(u.id, month, new Date()) })));

  await db.$transaction(async (tx) => {
    const period = await tx.payPeriod.upsert({
      where: { month },
      create: { month, status: "CLOSED", closedAt: new Date(), closedById: actor.id },
      update: { status: "CLOSED", closedAt: new Date(), closedById: actor.id },
    });
    await tx.monthlySummary.createMany({
      data: results.map((r) => ({ periodId: period.id, userId: r.userId, data: r.result as unknown as Prisma.InputJsonValue })),
    });
    if (organization.overtimeMode === "BANK") {
      await tx.hourBankEntry.createMany({
        data: results
          .filter((r) => r.result.summary.balanceMinutes !== 0)
          .map((r) => ({
            userId: r.userId,
            periodId: period.id,
            month,
            minutes: r.result.summary.balanceMinutes,
            expiresOn: r.result.summary.balanceMinutes > 0 ? creditExpiry(month, organization.hourBankValidityMonths) : null,
          })),
      });
    }
    await audit(
      { actorId: actor.id, action: "period.close", entity: "pay_period", entityId: period.id, after: { month, employees: results.length, mode: organization.overtimeMode } },
      tx,
    );
  });
}

/** Reabre o mês: apaga os totais congelados e os movimentos do banco daquele mês. */
export async function reopenMonth(actor: CurrentUser, month: string) {
  const period = await getPeriod(month);
  if (period?.status !== "CLOSED") throw new DomainError("Este mês não está fechado.");
  await db.$transaction(async (tx) => {
    await tx.monthlySummary.deleteMany({ where: { periodId: period.id } });
    await tx.hourBankEntry.deleteMany({ where: { periodId: period.id } });
    await tx.payPeriod.update({ where: { id: period.id }, data: { status: "REOPENED", reopenedAt: new Date() } });
    await audit({ actorId: actor.id, action: "period.reopen", entity: "pay_period", entityId: period.id, after: { month } }, tx);
  });
}
