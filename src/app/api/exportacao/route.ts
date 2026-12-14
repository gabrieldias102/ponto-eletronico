import { WARNING_LABELS } from "@/lib/calc";
import { decimalHours, toCsv } from "@/lib/dashboard";
import { can } from "@/lib/permissions";
import { formatShortTime, parseMonthKey } from "@/lib/time";
import { audit } from "@/server/audit";
import { getCurrentUser } from "@/server/auth/session";
import { closingOverview, hourBankFor } from "@/server/calculations";
import { getOrganization } from "@/server/organization";

function formatDateBr(key: string) {
  const [y, m, d] = key.split("-");
  return `${d}/${m}/${y}`;
}

/**
 * Exportação para a folha de pagamento (CSV para Excel).
 * ?mes=YYYY-MM&tipo=resumo (um funcionário por linha) | diario (um dia por linha). RH e Admin.
 * Mês fechado exporta os valores congelados; mês aberto exporta a prévia.
 */
export async function GET(request: Request) {
  const viewer = await getCurrentUser();
  if (!viewer) return new Response("Não autenticado", { status: 401 });
  if (!can(viewer.role, "period:close")) return new Response("Sem permissão", { status: 403 });

  const url = new URL(request.url);
  const month = url.searchParams.get("mes") ?? "";
  const type = url.searchParams.get("tipo") === "diario" ? "diario" : "resumo";
  if (!parseMonthKey(month)) return new Response("Mês inválido", { status: 400 });

  const [{ period, rows }, organization] = await Promise.all([closingOverview(month), getOrganization()]);
  const status = period?.status === "CLOSED" ? "Fechado" : "Prévia";
  let csv: string;

  if (type === "resumo") {
    const percents = [
      ...new Set([
        organization.overtimeWeekdayPercent,
        organization.overtimeRestDayPercent,
        ...rows.flatMap((r) => Object.keys(r.calc.summary.extraByPercent).map(Number)),
      ]),
    ].sort((a, b) => a - b);
    const bankMode = organization.overtimeMode === "BANK";
    const banks = bankMode ? await Promise.all(rows.map((r) => hourBankFor(r.user.id))) : [];

    csv = toCsv(
      [
        "Nome",
        "Setor",
        "Mês",
        "Situação",
        "Previsto (h)",
        "Trabalhado (h)",
        "Saldo (h)",
        ...percents.map((p) => `Hora extra ${p}% (h)`),
        "Horas a menos (h)",
        "Faltas sem abono",
        "Dias abonados",
        "Adicional noturno (h reduzidas)",
        ...(bankMode ? ["Banco de horas (h)"] : []),
      ],
      rows.map((r, i) => {
        const s = r.calc.summary;
        return [
          r.user.name,
          r.user.department?.name ?? "",
          month,
          status,
          decimalHours(s.expectedMinutes),
          decimalHours(s.workedMinutes),
          decimalHours(s.balanceMinutes),
          ...percents.map((p) => decimalHours(s.extraByPercent[p] ?? 0)),
          decimalHours(s.missingMinutes),
          s.unexcusedAbsences,
          s.abonoDays,
          decimalHours(s.nightReducedMinutes),
          ...(bankMode ? [decimalHours(banks[i].balanceMinutes)] : []),
        ];
      }),
    );
  } else {
    csv = toCsv(
      [
        "Nome",
        "Setor",
        "Data",
        "Marcações",
        "Previsto (h)",
        "Trabalhado (h)",
        "Saldo (h)",
        "Hora extra (h)",
        "% hora extra",
        "Horas a menos (h)",
        "Adicional noturno (h reduzidas)",
        "Abono",
        "Feriado",
        "Avisos",
      ],
      rows.flatMap((r) =>
        r.calc.days.map((d) => [
          r.user.name,
          r.user.department?.name ?? "",
          formatDateBr(d.date),
          d.punches.map((p) => formatShortTime(new Date(p))).join(" "),
          decimalHours(d.expectedMinutes),
          decimalHours(d.workedMinutes),
          decimalHours(d.balanceMinutes),
          decimalHours(d.extraMinutes),
          d.extraMinutes > 0 ? d.extraPercent : "",
          decimalHours(d.missingMinutes),
          decimalHours(d.nightReducedMinutes),
          d.absence === "full" ? "Dia inteiro" : d.absence === "partial" ? "Parcial" : "",
          d.holiday ? "Sim" : "",
          d.warnings.map((w) => WARNING_LABELS[w]).join(", "),
        ]),
      ),
    );
  }

  await audit({ actorId: viewer.id, action: "export.csv", entity: "pay_period", entityId: period?.id, after: { month, type, status } });

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="pontual-${type}-${month}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
