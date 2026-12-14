/**
 * Motor de cálculo de horas. Funções puras: recebem jornada prevista, marcações efetivas (já com ajustes)
 * e abonos, e devolvem os totais. Regras e referências legais em docs/calculos.md.
 */
import { addDays, toIntervals, weekdayOf, type Interval, type Period } from "@/lib/schedule";
import { dateKey, zonedToUtc } from "@/lib/time";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export type CalcSettings = {
  tolerancePerPunchMinutes: number;
  toleranceDailyMinutes: number;
  overtimeWeekdayPercent: number;
  overtimeRestDayPercent: number;
};

export type DayInput = {
  /** "YYYY-MM-DD" */
  date: string;
  /** Períodos previstos (feriado já aplicado: folga = lista vazia) */
  periods: Period[];
  holiday: boolean;
  /** Sem jornada atribuída neste dia (ex.: antes da primeira atribuição). Padrão: com jornada. */
  unscheduled?: boolean;
  /** Abono aprovado: dia inteiro ou janelas "HH:mm" */
  absence: { full: boolean; windows: { start: string; end: string }[] };
};

export type Warning = "ODD_PUNCHES" | "SHORT_BREAK" | "SHORT_REST" | "UNEXCUSED_ABSENCE";

export const WARNING_LABELS: Record<Warning, string> = {
  ODD_PUNCHES: "Marcação ímpar",
  SHORT_BREAK: "Intervalo curto",
  SHORT_REST: "Descanso < 11h",
  UNEXCUSED_ABSENCE: "Falta",
};

export type DayResult = {
  date: string;
  holiday: boolean;
  /** Domingo ou feriado: hora extra com o percentual de descanso */
  restDay: boolean;
  /** Horários efetivos considerados no dia, em ISO */
  punches: string[];
  expectedMinutes: number;
  workedMinutes: number;
  /** Trabalhado - previsto; 0 quando dentro da tolerância */
  balanceMinutes: number;
  extraMinutes: number;
  extraPercent: number;
  missingMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  nightMinutes: number;
  /** Minutos noturnos convertidos pela hora reduzida (52min30s) */
  nightReducedMinutes: number;
  withinTolerance: boolean;
  absence: "full" | "partial" | null;
  warnings: Warning[];
  unscheduled?: boolean;
  /** Hoje, antes do fim da jornada: ainda não conta falta nem horas a menos */
  inProgress?: boolean;
};

export type MonthSummary = {
  expectedMinutes: number;
  workedMinutes: number;
  balanceMinutes: number;
  /** Horas extras por percentual, ex.: { "50": 120, "100": 60 } */
  extraByPercent: Record<string, number>;
  missingMinutes: number;
  lateMinutes: number;
  unexcusedAbsences: number;
  abonoDays: number;
  nightMinutes: number;
  nightReducedMinutes: number;
  daysWithWarnings: number;
};

export type MonthResult = { days: DayResult[]; summary: MonthSummary };

// ---------------------------------------------------------------------------
// Utilidades de intervalo
// ---------------------------------------------------------------------------

function overlapMs(a: Interval, b: Interval): number {
  return Math.max(0, Math.min(a.end.getTime(), b.end.getTime()) - Math.max(a.start.getTime(), b.start.getTime()));
}

function minutes(ms: number): number {
  return Math.round(ms / MINUTE);
}

/** Distância (ms) de um instante a um intervalo; 0 se estiver dentro. */
function distance(t: Date, i: Interval): number {
  const x = t.getTime();
  if (x < i.start.getTime()) return i.start.getTime() - x;
  if (x > i.end.getTime()) return x - i.end.getTime();
  return 0;
}

/** Janelas noturnas (22h–5h) que podem tocar o dia: da noite anterior à noite seguinte. */
function nightWindows(date: string): Interval[] {
  return [-1, 0, 1].map((offset) => {
    const [y, m, d] = addDays(date, offset).split("-").map(Number);
    return { start: zonedToUtc(y, m, d, 22, 0), end: zonedToUtc(y, m, d + 1, 5, 0) };
  });
}

/** Hora noturna reduzida (CLT art. 73, §1º): 52min30s valem 60 min. */
export function reducedNightMinutes(realMinutes: number): number {
  return Math.round((realMinutes * 60) / 52.5);
}

// ---------------------------------------------------------------------------
// Atribuição das marcações aos dias
// ---------------------------------------------------------------------------

/** Distância máxima até um período previsto para a marcação ser atribuída àquele dia. */
const ATTRIBUTION_WINDOW = 6 * HOUR;

/**
 * Atribui cada marcação ao "dia de trabalho" a que pertence: o do período previsto mais próximo (até 6h);
 * sem período próximo, o dia local da marcação. Assim a saída das 07:00 de um turno 19:00–07:00 conta no dia
 * em que o turno começou.
 */
export function attributePunches(punches: Date[], days: DayInput[]): Map<string, Date[]> {
  const intervalsByDay = days.map((d) => ({ date: d.date, intervals: toIntervals(d.date, d.periods) }));
  const result = new Map<string, Date[]>(days.map((d) => [d.date, []]));

  for (const punch of [...punches].sort((a, b) => a.getTime() - b.getTime())) {
    let best: { date: string; dist: number } | null = null;
    for (const { date, intervals } of intervalsByDay) {
      for (const i of intervals) {
        const dist = distance(punch, i);
        if (dist <= ATTRIBUTION_WINDOW && (!best || dist < best.dist)) best = { date, dist };
      }
    }
    const date = best?.date ?? dateKey(punch);
    result.get(date)?.push(punch);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Dia
// ---------------------------------------------------------------------------

export function calculateDay(day: DayInput, punches: Date[], settings: CalcSettings): DayResult {
  const sorted = [...punches].sort((a, b) => a.getTime() - b.getTime());
  const pairs: Interval[] = [];
  for (let i = 0; i + 1 < sorted.length; i += 2) pairs.push({ start: sorted[i], end: sorted[i + 1] });

  const warnings: Warning[] = [];
  if (sorted.length % 2 === 1) warnings.push("ODD_PUNCHES");

  const workedMinutes = minutes(pairs.reduce((sum, p) => sum + (p.end.getTime() - p.start.getTime()), 0));

  // Previsto, descontando abonos.
  const intervals = toIntervals(day.date, day.periods);
  let expectedMs = intervals.reduce((sum, i) => sum + (i.end.getTime() - i.start.getTime()), 0);
  let absence: DayResult["absence"] = null;
  if (day.absence.full) {
    expectedMs = 0;
    absence = "full";
  } else if (day.absence.windows.length > 0) {
    const windows = toIntervals(day.date, day.absence.windows);
    for (const w of windows) for (const i of intervals) expectedMs -= overlapMs(w, i);
    absence = "partial";
  }
  const expectedMinutes = Math.max(0, minutes(expectedMs));

  // Tolerância (CLT art. 58, §1º): só quando cada marcação tem um horário previsto correspondente.
  let withinTolerance = false;
  let lateMinutes = 0;
  let earlyLeaveMinutes = 0;
  const comparable = absence === null && intervals.length > 0 && pairs.length === intervals.length;
  if (comparable) {
    const deviations: number[] = [];
    pairs.forEach((p, i) => {
      const inDiff = minutes(p.start.getTime() - intervals[i].start.getTime());
      const outDiff = minutes(intervals[i].end.getTime() - p.end.getTime());
      deviations.push(Math.abs(inDiff), Math.abs(outDiff));
      lateMinutes += Math.max(0, inDiff);
      earlyLeaveMinutes += Math.max(0, outDiff);
    });
    const total = deviations.reduce((a, b) => a + b, 0);
    withinTolerance =
      deviations.every((d) => d <= settings.tolerancePerPunchMinutes) && total <= settings.toleranceDailyMinutes;
  }
  if (withinTolerance) {
    lateMinutes = 0;
    earlyLeaveMinutes = 0;
  }

  const balanceMinutes = withinTolerance ? 0 : workedMinutes - expectedMinutes;
  const restDay = day.holiday || weekdayOf(day.date) === 0;

  // Intervalo intrajornada (CLT art. 71): mais de 6h de trabalho exige ao menos 1h de pausa.
  if (workedMinutes > 360) {
    const breaks = pairs.slice(1).map((p, i) => minutes(p.start.getTime() - pairs[i].end.getTime()));
    if (breaks.length === 0 || Math.max(...breaks) < 60) warnings.push("SHORT_BREAK");
  }

  const unexcused = expectedMinutes > 0 && sorted.length === 0 && absence === null;
  if (unexcused) warnings.push("UNEXCUSED_ABSENCE");

  const windows = nightWindows(day.date);
  const nightMinutes = minutes(pairs.reduce((sum, p) => sum + windows.reduce((s, w) => s + overlapMs(p, w), 0), 0));

  return {
    date: day.date,
    holiday: day.holiday,
    ...(day.unscheduled ? { unscheduled: true } : {}),
    restDay,
    punches: sorted.map((p) => p.toISOString()),
    expectedMinutes,
    workedMinutes,
    balanceMinutes,
    extraMinutes: Math.max(0, balanceMinutes),
    extraPercent: restDay ? settings.overtimeRestDayPercent : settings.overtimeWeekdayPercent,
    missingMinutes: Math.max(0, -balanceMinutes),
    lateMinutes,
    earlyLeaveMinutes,
    nightMinutes,
    nightReducedMinutes: reducedNightMinutes(nightMinutes),
    withinTolerance,
    absence,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Mês
// ---------------------------------------------------------------------------

/** Descanso mínimo entre jornadas (CLT art. 66). */
const MIN_REST = 11 * HOUR;

/**
 * Calcula os dias de `days` (em ordem). `previousLastPunch` é a última marcação do dia anterior ao período,
 * para conferir o descanso entre jornadas no primeiro dia.
 */
export function calculateMonth(
  days: DayInput[],
  punchesByDay: Map<string, Date[]>,
  settings: CalcSettings,
  previousLastPunch: Date | null = null,
): MonthResult {
  const results: DayResult[] = [];
  let lastOut = previousLastPunch;

  for (const day of days) {
    const punches = punchesByDay.get(day.date) ?? [];
    const result = calculateDay(day, punches, settings);
    if (punches.length > 0) {
      const first = new Date(result.punches[0]);
      if (lastOut && first.getTime() - lastOut.getTime() < MIN_REST) result.warnings.push("SHORT_REST");
      lastOut = new Date(result.punches.at(-1)!);
    }
    results.push(result);
  }

  return { days: results, summary: summarize(results) };
}

export function summarize(days: DayResult[]): MonthSummary {
  const extraByPercent: Record<string, number> = {};
  for (const d of days) {
    if (d.extraMinutes > 0) extraByPercent[d.extraPercent] = (extraByPercent[d.extraPercent] ?? 0) + d.extraMinutes;
  }
  const sum = (f: (d: DayResult) => number) => days.reduce((s, d) => s + f(d), 0);
  return {
    expectedMinutes: sum((d) => d.expectedMinutes),
    workedMinutes: sum((d) => d.workedMinutes),
    balanceMinutes: sum((d) => d.balanceMinutes),
    extraByPercent,
    missingMinutes: sum((d) => d.missingMinutes),
    lateMinutes: sum((d) => d.lateMinutes),
    unexcusedAbsences: days.filter((d) => d.warnings.includes("UNEXCUSED_ABSENCE")).length,
    abonoDays: days.filter((d) => d.absence === "full").length,
    nightMinutes: sum((d) => d.nightMinutes),
    nightReducedMinutes: sum((d) => d.nightReducedMinutes),
    daysWithWarnings: days.filter((d) => d.warnings.length > 0).length,
  };
}

// ---------------------------------------------------------------------------
// Banco de horas
// ---------------------------------------------------------------------------

/** Último dia do mês `month` + `validityMonths` ("2026-10" + 6 → "2027-04-30"). */
export function creditExpiry(month: string, validityMonths: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + validityMonths + 1, 0)).toISOString().slice(0, 10);
}

export type BankEntry = { month: string; minutes: number; expiresOn: string | null };

export type BankStatus = {
  /** Créditos válidos - débitos em aberto */
  balanceMinutes: number;
  /** Créditos ainda válidos, do mais antigo ao mais novo */
  credits: { month: string; remainingMinutes: number; expiresOn: string }[];
  /** Débito ainda não compensado */
  debtMinutes: number;
  /** Créditos que venceram sem compensação (a pagar como hora extra) */
  expiredMinutes: number;
};

/**
 * Saldo do banco em `today`. Os movimentos são processados por mês: débito consome os créditos mais antigos
 * ainda válidos; crédito novo quita primeiro o débito em aberto. Crédito vencido sem uso vira "a pagar".
 */
export function bankStatus(entries: BankEntry[], today: string): BankStatus {
  const credits: { month: string; remainingMinutes: number; expiresOn: string }[] = [];
  let debt = 0;
  let expired = 0;

  const expireUntil = (day: string) => {
    for (const c of credits) {
      if (c.remainingMinutes > 0 && c.expiresOn < day) {
        expired += c.remainingMinutes;
        c.remainingMinutes = 0;
      }
    }
  };

  for (const e of [...entries].sort((a, b) => a.month.localeCompare(b.month))) {
    expireUntil(`${e.month}-01`);
    if (e.minutes >= 0) {
      const pay = Math.min(debt, e.minutes);
      debt -= pay;
      if (e.minutes - pay > 0) credits.push({ month: e.month, remainingMinutes: e.minutes - pay, expiresOn: e.expiresOn ?? "9999-12-31" });
    } else {
      let toConsume = -e.minutes;
      for (const c of credits) {
        if (toConsume === 0) break;
        const used = Math.min(c.remainingMinutes, toConsume);
        c.remainingMinutes -= used;
        toConsume -= used;
      }
      debt += toConsume;
    }
  }
  expireUntil(today);

  const valid = credits.filter((c) => c.remainingMinutes > 0);
  return {
    balanceMinutes: valid.reduce((s, c) => s + c.remainingMinutes, 0) - debt,
    credits: valid,
    debtMinutes: debt,
    expiredMinutes: expired,
  };
}

/** "+2h30", "-0h15", "0h00" */
export function formatBalance(minutesValue: number): string {
  const sign = minutesValue > 0 ? "+" : minutesValue < 0 ? "-" : "";
  const abs = Math.abs(minutesValue);
  return `${sign}${Math.floor(abs / 60)}h${String(abs % 60).padStart(2, "0")}`;
}

/** "8h48" sem sinal */
export function formatDuration(minutesValue: number): string {
  return `${Math.floor(minutesValue / 60)}h${String(minutesValue % 60).padStart(2, "0")}`;
}
