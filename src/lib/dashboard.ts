import type { Interval } from "@/lib/schedule";

export type TodayStatus =
  | "WORKING"
  | "ON_BREAK"
  | "DONE"
  | "LATE"
  | "NOT_STARTED"
  | "DAY_OFF"
  | "HOLIDAY"
  | "ABSENCE"
  | "NO_SCHEDULE";

export const TODAY_STATUS_LABELS: Record<TodayStatus, string> = {
  WORKING: "Em jornada",
  ON_BREAK: "Em intervalo",
  DONE: "Encerrou",
  LATE: "Atrasado",
  NOT_STARTED: "Ainda não começou",
  DAY_OFF: "Folga",
  HOLIDAY: "Feriado",
  ABSENCE: "Abonado",
  NO_SCHEDULE: "Sem jornada",
};

/** Ordem de exibição no painel: o que pede atenção primeiro. */
export const TODAY_STATUS_ORDER: TodayStatus[] = [
  "LATE",
  "WORKING",
  "ON_BREAK",
  "NOT_STARTED",
  "DONE",
  "ABSENCE",
  "HOLIDAY",
  "DAY_OFF",
  "NO_SCHEDULE",
];

type Input = {
  now: Date;
  /** Períodos previstos de hoje (e o turno noturno de ontem que ainda não terminou), em UTC */
  intervals: Interval[];
  /** Marcações efetivas atribuídas a hoje */
  punches: Date[];
  hasSchedule: boolean;
  holiday: boolean;
  fullAbsence: boolean;
  /** Tolerância por marcação: atraso só a partir daqui */
  toleranceMinutes: number;
};

/**
 * Situação do funcionário agora. Marcações ímpares = em jornada. Pares, com período ainda por vir = em intervalo.
 * Sem marcação: atrasado se o primeiro período começou há mais que a tolerância.
 */
export function todayStatus({ now, intervals, punches, hasSchedule, holiday, fullAbsence, toleranceMinutes }: Input): TodayStatus {
  const t = now.getTime();
  if (punches.length % 2 === 1) return "WORKING";

  const lastEnd = intervals.length ? Math.max(...intervals.map((i) => i.end.getTime())) : null;
  if (punches.length > 0) return lastEnd !== null && t < lastEnd ? "ON_BREAK" : "DONE";

  if (fullAbsence) return "ABSENCE";
  if (!hasSchedule) return "NO_SCHEDULE";
  if (intervals.length === 0) return holiday ? "HOLIDAY" : "DAY_OFF";

  const firstStart = Math.min(...intervals.map((i) => i.start.getTime()));
  if (t > firstStart + toleranceMinutes * 60_000) return "LATE";
  return "NOT_STARTED";
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** Horas decimais com vírgula, como as folhas de pagamento costumam importar: 528 min → "8,80". */
export function decimalHours(minutes: number): string {
  return (minutes / 60).toFixed(2).replace(".", ",");
}

function escapeCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  // Evita que o Excel interprete o texto como fórmula (CSV injection).
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(,\d+)?$/.test(text) ? `'${text}` : text;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** CSV para Excel em português: separador ";", quebra CRLF e BOM UTF-8 para acentos. */
export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  const lines = [header, ...rows].map((r) => r.map(escapeCell).join(";"));
  return `﻿${lines.join("\r\n")}\r\n`;
}
