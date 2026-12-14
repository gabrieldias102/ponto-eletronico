import "server-only";
import { effectivePunches } from "@/lib/adjustments";
import { attributePunches, type DayInput } from "@/lib/calc";
import { todayStatus, type TodayStatus } from "@/lib/dashboard";
import { addDays, toIntervals } from "@/lib/schedule";
import { dateKey, monthKey, parseDayKey } from "@/lib/time";
import type { CurrentUser } from "@/server/auth/session";
import { monthFor } from "@/server/calculations";
import { db } from "@/server/db";
import { getOrganization } from "@/server/organization";
import { expectedDays } from "@/server/schedules";
import { teamScope } from "@/server/team";

export type TeamMemberToday = {
  id: string;
  name: string;
  department: string | null;
  status: TodayStatus;
  lastPunch: string | null;
};

/** Situação de agora de cada funcionário que o usuário pode ver (RH/Admin: todos; gestor: seus setores). */
export async function teamToday(viewer: CurrentUser, now = new Date()): Promise<TeamMemberToday[]> {
  const scope = teamScope(viewer);
  if (!scope) return [];

  const today = dateKey(now);
  const yesterday = addDays(today, -1);
  const rangeStart = parseDayKey(yesterday)!.start;
  const rangeEnd = parseDayKey(today)!.end;

  const [organization, members] = await Promise.all([
    getOrganization(),
    db.user.findMany({
      where: { AND: [scope, { active: true }] },
      select: { id: true, name: true, department: { select: { name: true } } },
      orderBy: { name: "asc" },
    }),
  ]);

  return Promise.all(
    members.map(async (m) => {
      const [expected, entries, adjustments] = await Promise.all([
        expectedDays(m.id, [yesterday, today]),
        db.timeEntry.findMany({
          where: { userId: m.id, punchedAt: { gte: rangeStart, lt: rangeEnd } },
          select: { id: true, punchedAt: true },
        }),
        db.adjustmentRequest.findMany({
          where: {
            userId: m.id,
            status: "APPROVED",
            OR: [
              { requestedAt: { gte: rangeStart, lt: rangeEnd } },
              { type: "ABSENCE", date: { lte: today }, endDate: { gte: today } },
            ],
          },
          select: { id: true, type: true, requestedAt: true, timeEntryId: true, absenceStart: true },
        }),
      ]);

      const inputs: DayInput[] = expected.map((e) => ({
        date: e.date,
        periods: e.periods,
        holiday: e.holiday !== null,
        absence: { full: false, windows: [] },
      }));
      const punches = effectivePunches(entries, adjustments)
        .filter((p) => p.kind === "adjustment" || !p.superseded)
        .map((p) => p.at);
      const byDay = attributePunches(punches, inputs);
      const todayPunches = byDay.get(today) ?? [];

      // Turno noturno de ontem que ainda não terminou conta como "hoje" para o painel.
      const [y, t] = expected;
      const openYesterday = toIntervals(yesterday, y.periods).filter((i) => i.end > now);
      const intervals = [...openYesterday, ...toIntervals(today, t.periods)];
      const nightPunches = openYesterday.length > 0 ? (byDay.get(yesterday) ?? []) : [];

      const all = [...nightPunches, ...todayPunches];
      const status = todayStatus({
        now,
        intervals,
        punches: all,
        hasSchedule: t.schedule !== null || y.schedule !== null,
        holiday: t.holiday !== null,
        fullAbsence: adjustments.some((a) => a.type === "ABSENCE" && !a.absenceStart),
        toleranceMinutes: organization.tolerancePerPunchMinutes,
      });

      return {
        id: m.id,
        name: m.name,
        department: m.department?.name ?? null,
        status,
        lastPunch: all.length ? all.sort((a, b) => a.getTime() - b.getTime()).at(-1)!.toISOString() : null,
      };
    }),
  );
}

/** Totais do mês corrente (prévia) somando a equipe visível. */
export async function teamMonthTotals(viewer: CurrentUser) {
  const scope = teamScope(viewer);
  if (!scope) return null;
  const members = await db.user.findMany({ where: { AND: [scope, { active: true }] }, select: { id: true } });
  const month = monthKey(new Date());
  const results = await Promise.all(members.map((m) => monthFor(m.id, month)));

  const totals = { extraMinutes: 0, missingMinutes: 0, unexcusedAbsences: 0, nightReducedMinutes: 0, peopleWithWarnings: 0 };
  for (const r of results) {
    totals.extraMinutes += Object.values(r.summary.extraByPercent).reduce((a, b) => a + b, 0);
    totals.missingMinutes += r.summary.missingMinutes;
    totals.unexcusedAbsences += r.summary.unexcusedAbsences;
    totals.nightReducedMinutes += r.summary.nightReducedMinutes;
    if (r.summary.daysWithWarnings > 0) totals.peopleWithWarnings += 1;
  }
  return { month, people: members.length, ...totals };
}
