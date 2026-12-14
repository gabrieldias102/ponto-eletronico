import { LockIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBalance, formatDuration, type DayResult, type MonthSummary, type Warning } from "@/lib/calc";
import { formatDateTime, formatDay, formatShortTime, parseDayKey } from "@/lib/time";
import { cn } from "@/lib/utils";

export const WARNING_LABELS: Record<Warning, string> = {
  ODD_PUNCHES: "Marcação ímpar",
  SHORT_BREAK: "Intervalo curto",
  SHORT_REST: "Descanso < 11h",
  UNEXCUSED_ABSENCE: "Falta",
};

type Bank = { balanceMinutes: number; expiredMinutes: number; credits: { remainingMinutes: number; expiresOn: string }[] };

type Props = {
  summary: MonthSummary;
  days: DayResult[];
  closed: boolean;
  calculatedAt: string;
  mode: "BANK" | "PAY";
  bank?: Bank;
};

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "positive" | "negative" }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={cn(
          "text-xl font-semibold tabular-nums",
          tone === "positive" && "text-emerald-700 dark:text-emerald-400",
          tone === "negative" && "text-destructive",
        )}
      >
        {value}
      </p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function formatExpiry(key: string) {
  const [y, m, d] = key.split("-");
  return `${d}/${m}/${y}`;
}

export function MonthSummaryView({ summary, days, closed, calculatedAt, mode, bank }: Props) {
  const extras = Object.entries(summary.extraByPercent).sort(([a], [b]) => Number(a) - Number(b));
  const tone = (m: number) => (m > 0 ? "positive" : m < 0 ? "negative" : undefined);
  const nextExpiry = bank?.credits[0];

  return (
    <section className="mb-8 flex flex-col gap-4">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {closed ? (
          <>
            <LockIcon className="size-3" /> Mês fechado em {formatDateTime(new Date(calculatedAt))}. Os valores não mudam mais.
          </>
        ) : (
          "Prévia: os valores podem mudar até o fechamento do mês."
        )}
      </p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <Stat label="Previsto" value={formatDuration(summary.expectedMinutes)} />
        <Stat label="Trabalhado" value={formatDuration(summary.workedMinutes)} />
        <Stat label="Saldo do mês" value={formatBalance(summary.balanceMinutes)} tone={tone(summary.balanceMinutes)} />
        <Stat
          label="Horas extras"
          value={formatDuration(extras.reduce((s, [, m]) => s + m, 0))}
          hint={extras.length ? extras.map(([p, m]) => `${formatDuration(m)} a ${p}%`).join(" · ") : undefined}
        />
        <Stat
          label="Horas a menos"
          value={formatDuration(summary.missingMinutes)}
          hint={summary.unexcusedAbsences ? `${summary.unexcusedAbsences} falta(s) sem abono` : undefined}
          tone={summary.missingMinutes > 0 ? "negative" : undefined}
        />
        <Stat
          label="Adicional noturno"
          value={formatDuration(summary.nightReducedMinutes)}
          hint={summary.nightMinutes ? `${formatDuration(summary.nightMinutes)} de relógio` : undefined}
        />
        {summary.abonoDays ? <Stat label="Dias abonados" value={String(summary.abonoDays)} /> : null}
        {mode === "BANK" && bank ? (
          <Stat
            label="Banco de horas"
            value={formatBalance(bank.balanceMinutes)}
            tone={tone(bank.balanceMinutes)}
            hint={
              nextExpiry
                ? `${formatDuration(nextExpiry.remainingMinutes)} vencem em ${formatExpiry(nextExpiry.expiresOn)}`
                : "Meses fechados; o mês atual entra no fechamento"
            }
          />
        ) : null}
      </div>

      {days.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Dia</TableHead>
                <TableHead>Marcações</TableHead>
                <TableHead className="text-right">Previsto</TableHead>
                <TableHead className="text-right">Trabalhado</TableHead>
                <TableHead className="text-right">Saldo</TableHead>
                <TableHead>Observações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {days.map((d) => {
                const notes: { label: string; tone?: "warn" | "info" }[] = [];
                if (d.inProgress) notes.push({ label: "Em andamento", tone: "info" });
                if (d.holiday) notes.push({ label: "Feriado", tone: "info" });
                if (d.absence === "full") notes.push({ label: "Abonado", tone: "info" });
                if (d.absence === "partial") notes.push({ label: "Abono parcial", tone: "info" });
                if (d.unscheduled && d.workedMinutes === 0) notes.push({ label: "Sem jornada" });
                else if (d.expectedMinutes === 0 && !d.absence && !d.holiday && d.workedMinutes === 0) notes.push({ label: "Folga" });
                if (d.extraMinutes > 0) notes.push({ label: `Extra ${d.extraPercent}%`, tone: "info" });
                if (d.withinTolerance && d.workedMinutes !== d.expectedMinutes) notes.push({ label: "Na tolerância" });
                for (const w of d.warnings) notes.push({ label: WARNING_LABELS[w], tone: "warn" });

                return (
                  <TableRow key={d.date} className={cn(d.expectedMinutes === 0 && d.workedMinutes === 0 && "text-muted-foreground")}>
                    <TableCell className="whitespace-nowrap font-medium">{formatDay(parseDayKey(d.date)!.start)}</TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {d.punches.length ? d.punches.map((p) => formatShortTime(new Date(p))).join("  ") : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{d.expectedMinutes ? formatDuration(d.expectedMinutes) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{d.workedMinutes ? formatDuration(d.workedMinutes) : "—"}</TableCell>
                    <TableCell
                      className={cn(
                        "text-right tabular-nums",
                        d.balanceMinutes > 0 && "text-emerald-700 dark:text-emerald-400",
                        d.balanceMinutes < 0 && "text-destructive",
                      )}
                    >
                      {d.balanceMinutes ? formatBalance(d.balanceMinutes) : "—"}
                    </TableCell>
                    <TableCell>
                      <span className="flex flex-wrap gap-1">
                        {notes.map((n) => (
                          <Badge
                            key={n.label}
                            variant={n.tone === "warn" ? "outline" : "secondary"}
                            className={cn(n.tone === "warn" && "border-amber-300 text-amber-800 dark:border-amber-800 dark:text-amber-300")}
                          >
                            {n.label}
                          </Badge>
                        ))}
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : null}
      {bank && bank.expiredMinutes > 0 ? (
        <p className="text-sm text-amber-800 dark:text-amber-300">
          {formatDuration(bank.expiredMinutes)} do banco venceram sem compensação e devem ser pagas como hora extra.
        </p>
      ) : null}
    </section>
  );
}
