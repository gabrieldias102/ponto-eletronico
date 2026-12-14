import { describe, expect, it } from "vitest";
import { decimalHours, toCsv, todayStatus } from "./dashboard";
import { toIntervals } from "./schedule";

const DAY = "2026-12-14"; // segunda-feira
const at = (hhmm: string) => new Date(`${DAY}T${hhmm}:00-03:00`);
const intervals = toIntervals(DAY, [
  { start: "08:00", end: "12:00" },
  { start: "13:00", end: "17:48" },
]);
const base = { intervals, punches: [], hasSchedule: true, holiday: false, fullAbsence: false, toleranceMinutes: 5 };

describe("todayStatus", () => {
  it("antes do início e dentro da tolerância: ainda não começou", () => {
    expect(todayStatus({ ...base, now: at("07:50") })).toBe("NOT_STARTED");
    expect(todayStatus({ ...base, now: at("08:05") })).toBe("NOT_STARTED");
  });

  it("passou da tolerância sem marcar: atrasado", () => {
    expect(todayStatus({ ...base, now: at("08:06") })).toBe("LATE");
  });

  it("marcações ímpares: em jornada; pares com período por vir: em intervalo; depois: encerrou", () => {
    expect(todayStatus({ ...base, now: at("09:00"), punches: [at("08:00")] })).toBe("WORKING");
    expect(todayStatus({ ...base, now: at("12:30"), punches: [at("08:00"), at("12:00")] })).toBe("ON_BREAK");
    expect(todayStatus({ ...base, now: at("18:00"), punches: [at("08:00"), at("12:00"), at("13:00"), at("17:48")] })).toBe("DONE");
  });

  it("folga, feriado, abono e sem jornada", () => {
    expect(todayStatus({ ...base, intervals: [], now: at("10:00") })).toBe("DAY_OFF");
    expect(todayStatus({ ...base, intervals: [], holiday: true, now: at("10:00") })).toBe("HOLIDAY");
    expect(todayStatus({ ...base, fullAbsence: true, now: at("10:00") })).toBe("ABSENCE");
    expect(todayStatus({ ...base, hasSchedule: false, intervals: [], now: at("10:00") })).toBe("NO_SCHEDULE");
  });

  it("quem marcou ponto na folga aparece em jornada", () => {
    expect(todayStatus({ ...base, intervals: [], now: at("10:00"), punches: [at("09:00")] })).toBe("WORKING");
  });
});

describe("CSV", () => {
  it("horas decimais com vírgula", () => {
    expect(decimalHours(528)).toBe("8,80");
    expect(decimalHours(-90)).toBe("-1,50");
    expect(decimalHours(0)).toBe("0,00");
  });

  it("usa ; e CRLF, com BOM e aspas quando preciso", () => {
    const csv = toCsv(["Nome", "Obs"], [["Ana; Maria", 'diz "oi"']]);
    expect(csv.startsWith("﻿Nome;Obs\r\n")).toBe(true);
    expect(csv).toContain('"Ana; Maria";"diz ""oi"""');
  });

  it("neutraliza texto que o Excel leria como fórmula, sem mexer em números negativos", () => {
    const csv = toCsv(["a", "b"], [["=HYPERLINK(1)", "-1,50"]]);
    expect(csv).toContain("'=HYPERLINK(1);-1,50");
  });
});
