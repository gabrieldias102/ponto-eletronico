import { describe, expect, it } from "vitest";
import {
  attributePunches,
  bankStatus,
  calculateDay,
  calculateMonth,
  creditExpiry,
  formatBalance,
  reducedNightMinutes,
  type CalcSettings,
  type DayInput,
} from "./calc";

const settings: CalcSettings = {
  tolerancePerPunchMinutes: 5,
  toleranceDailyMinutes: 10,
  overtimeWeekdayPercent: 50,
  overtimeRestDayPercent: 100,
};

const COMMERCIAL = [
  { start: "08:00", end: "12:00" },
  { start: "13:00", end: "17:48" },
];

const day = (date: string, periods = COMMERCIAL, extra: Partial<DayInput> = {}): DayInput => ({
  date,
  periods,
  holiday: false,
  absence: { full: false, windows: [] },
  ...extra,
});

/** Horário local de São Paulo (UTC-3) */
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00-03:00`);
const punches = (date: string, ...times: string[]) => times.map((t) => at(date, t));

// 16/10/2026 é sexta; 18/10/2026 é domingo.
const FRI = "2026-10-16";
const SUN = "2026-10-18";

describe("calculateDay — jornada comercial", () => {
  it("dia exato: sem saldo", () => {
    const r = calculateDay(day(FRI), punches(FRI, "08:00", "12:00", "13:00", "17:48"), settings);
    expect(r.expectedMinutes).toBe(528);
    expect(r.workedMinutes).toBe(528);
    expect(r.balanceMinutes).toBe(0);
    expect(r.warnings).toEqual([]);
  });

  it("variações dentro da tolerância (até 5 min por marcação e 10 no dia) são ignoradas", () => {
    const r = calculateDay(day(FRI), punches(FRI, "08:04", "12:00", "13:03", "17:50"), settings);
    expect(r.withinTolerance).toBe(true);
    expect(r.balanceMinutes).toBe(0);
    expect(r.lateMinutes).toBe(0);
  });

  it("passou da tolerância: conta o tempo todo (Súmula 366)", () => {
    // 6 min de atraso na entrada: a marcação passa de 5 min.
    const r = calculateDay(day(FRI), punches(FRI, "08:06", "12:00", "13:00", "17:48"), settings);
    expect(r.withinTolerance).toBe(false);
    expect(r.balanceMinutes).toBe(-6);
    expect(r.missingMinutes).toBe(6);
    expect(r.lateMinutes).toBe(6);
  });

  it("soma do dia acima de 10 min também tira da tolerância", () => {
    const r = calculateDay(day(FRI), punches(FRI, "08:04", "11:56", "13:04", "17:48"), settings);
    expect(r.withinTolerance).toBe(false);
    expect(r.balanceMinutes).toBe(-12);
  });

  it("hora extra em dia útil sai a 50%", () => {
    const r = calculateDay(day(FRI), punches(FRI, "08:00", "12:00", "13:00", "19:48"), settings);
    expect(r.extraMinutes).toBe(120);
    expect(r.extraPercent).toBe(50);
  });

  it("marcação ímpar: não conta o par incompleto e avisa", () => {
    const r = calculateDay(day(FRI), punches(FRI, "08:00", "12:00", "13:00"), settings);
    expect(r.workedMinutes).toBe(240);
    expect(r.warnings).toContain("ODD_PUNCHES");
  });

  it("falta sem abono", () => {
    const r = calculateDay(day(FRI), [], settings);
    expect(r.missingMinutes).toBe(528);
    expect(r.warnings).toContain("UNEXCUSED_ABSENCE");
  });

  it("abono do dia inteiro zera o previsto", () => {
    const r = calculateDay(day(FRI, COMMERCIAL, { absence: { full: true, windows: [] } }), [], settings);
    expect(r.expectedMinutes).toBe(0);
    expect(r.balanceMinutes).toBe(0);
    expect(r.absence).toBe("full");
    expect(r.warnings).not.toContain("UNEXCUSED_ABSENCE");
  });

  it("abono parcial desconta só o período abonado", () => {
    const input = day(FRI, COMMERCIAL, { absence: { full: false, windows: [{ start: "14:00", end: "16:00" }] } });
    const r = calculateDay(input, punches(FRI, "08:00", "12:00", "13:00", "14:00", "16:00", "17:48"), settings);
    expect(r.expectedMinutes).toBe(528 - 120);
    expect(r.workedMinutes).toBe(528 - 120);
    expect(r.balanceMinutes).toBe(0);
  });

  it("intervalo de almoço menor que 1h em jornada acima de 6h gera aviso", () => {
    const r = calculateDay(day(FRI), punches(FRI, "08:00", "12:00", "12:30", "17:18"), settings);
    expect(r.warnings).toContain("SHORT_BREAK");
  });
});

describe("calculateDay — descanso, feriado e noturno", () => {
  it("trabalho no domingo (folga) vira hora extra a 100%", () => {
    const r = calculateDay(day(SUN, []), punches(SUN, "09:00", "13:00"), settings);
    expect(r.expectedMinutes).toBe(0);
    expect(r.extraMinutes).toBe(240);
    expect(r.extraPercent).toBe(100);
  });

  it("feriado também é a 100%", () => {
    const r = calculateDay(day(FRI, [], { holiday: true }), punches(FRI, "08:00", "10:00"), settings);
    expect(r.restDay).toBe(true);
    expect(r.extraPercent).toBe(100);
  });

  it("hora noturna: 22h–5h, com hora reduzida", () => {
    const night = [{ start: "19:00", end: "07:00" }];
    const r = calculateDay(
      day(FRI, night),
      [at(FRI, "19:00"), at("2026-10-17", "07:00")],
      { ...settings, toleranceDailyMinutes: 10 },
    );
    expect(r.workedMinutes).toBe(720);
    expect(r.nightMinutes).toBe(7 * 60);
    expect(r.nightReducedMinutes).toBe(480);
    expect(reducedNightMinutes(52.5)).toBe(60);
  });
});

describe("attributePunches", () => {
  it("saída do turno noturno conta no dia em que o turno começou", () => {
    const night = [{ start: "19:00", end: "07:00" }];
    const days = [day(FRI, night), day("2026-10-17", [])];
    const map = attributePunches([at(FRI, "19:02"), at("2026-10-17", "07:05")], days);
    expect(map.get(FRI)).toHaveLength(2);
    expect(map.get("2026-10-17")).toHaveLength(0);
  });

  it("sem período próximo, usa o dia local", () => {
    const days = [day(FRI), day("2026-10-17", [])];
    const map = attributePunches([at("2026-10-17", "10:00")], days);
    expect(map.get("2026-10-17")).toHaveLength(1);
  });
});

describe("calculateMonth", () => {
  it("soma o mês e separa horas extras por percentual", () => {
    const days = [day(FRI), day("2026-10-17", []), day(SUN, [])];
    const map = new Map([
      [FRI, punches(FRI, "08:00", "12:00", "13:00", "18:48")],
      ["2026-10-17", []],
      [SUN, punches(SUN, "09:00", "11:00")],
    ]);
    const { summary } = calculateMonth(days, map, settings);
    expect(summary.extraByPercent).toEqual({ "50": 60, "100": 120 });
    expect(summary.balanceMinutes).toBe(180);
  });

  it("menos de 11h entre jornadas gera aviso", () => {
    const sat = "2026-10-17";
    const days = [day(FRI), day(sat, [{ start: "06:00", end: "10:00" }])];
    const map = new Map([
      [FRI, punches(FRI, "08:00", "12:00", "13:00", "22:00")],
      [sat, punches(sat, "06:00", "10:00")],
    ]);
    const { days: result } = calculateMonth(days, map, settings);
    expect(result[1].warnings).toContain("SHORT_REST");
  });
});

describe("banco de horas", () => {
  it("validade termina no último dia do mês de vencimento", () => {
    expect(creditExpiry("2026-10", 6)).toBe("2027-04-30");
    expect(creditExpiry("2026-08", 6)).toBe("2027-02-28");
  });

  it("débito consome os créditos mais antigos", () => {
    const s = bankStatus(
      [
        { month: "2026-08", minutes: 120, expiresOn: "2027-02-28" },
        { month: "2026-09", minutes: 60, expiresOn: "2027-03-31" },
        { month: "2026-10", minutes: -150, expiresOn: null },
      ],
      "2026-11-01",
    );
    expect(s.balanceMinutes).toBe(30);
    expect(s.credits).toEqual([{ month: "2026-09", remainingMinutes: 30, expiresOn: "2027-03-31" }]);
  });

  it("crédito novo quita o débito em aberto", () => {
    const s = bankStatus(
      [
        { month: "2026-08", minutes: -90, expiresOn: null },
        { month: "2026-09", minutes: 120, expiresOn: "2027-03-31" },
      ],
      "2026-10-01",
    );
    expect(s.debtMinutes).toBe(0);
    expect(s.balanceMinutes).toBe(30);
  });

  it("crédito vencido sem uso vira 'a pagar'", () => {
    const s = bankStatus([{ month: "2026-01", minutes: 200, expiresOn: "2026-07-31" }], "2026-08-01");
    expect(s.balanceMinutes).toBe(0);
    expect(s.expiredMinutes).toBe(200);
  });

  it("formata saldos", () => {
    expect(formatBalance(150)).toBe("+2h30");
    expect(formatBalance(-15)).toBe("-0h15");
    expect(formatBalance(0)).toBe("0h00");
  });
});
