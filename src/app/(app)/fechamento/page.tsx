import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangleIcon, DownloadIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { MonthNav } from "@/components/timesheet/month-nav";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBalance, formatDuration } from "@/lib/calc";
import { can } from "@/lib/permissions";
import { formatDateTime, formatMonth, monthKey, parseMonthKey, shiftMonth } from "@/lib/time";
import { cn } from "@/lib/utils";
import { requirePermission } from "@/server/auth/session";
import { closingOverview } from "@/server/calculations";
import { getOrganization } from "@/server/organization";
import { PeriodActions } from "./period-actions";

export const metadata: Metadata = { title: "Fechamento" };

export default async function ClosingPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const viewer = await requirePermission("period:close");
  const current = monthKey(new Date());
  const requested = (await searchParams).mes;
  // Por padrão, o mês anterior (o que normalmente está para fechar).
  const month = parseMonthKey(requested) ? requested! : shiftMonth(current, -1);
  const [{ period, pendingAdjustments, rows }, organization] = await Promise.all([closingOverview(month), getOrganization()]);

  const closed = period?.status === "CLOSED";
  const monthLabel = formatMonth(parseMonthKey(month)!.start).toLowerCase();
  const blockedReason =
    month >= current
      ? "Só é possível fechar meses que já terminaram."
      : pendingAdjustments > 0
        ? `Há ${pendingAdjustments} ajuste(s) pendente(s) neste mês.`
        : null;

  const totals = rows.reduce(
    (t, r) => {
      const s = r.calc.summary;
      t.balance += s.balanceMinutes;
      t.missing += s.missingMinutes;
      t.night += s.nightReducedMinutes;
      t.absences += s.unexcusedAbsences;
      for (const [p, m] of Object.entries(s.extraByPercent)) t.extra[p] = (t.extra[p] ?? 0) + m;
      return t;
    },
    { balance: 0, missing: 0, night: 0, absences: 0, extra: {} as Record<string, number> },
  );
  const percents = [organization.overtimeWeekdayPercent, organization.overtimeRestDayPercent].map(String);
  const withWarnings = rows.filter((r) => r.calc.summary.daysWithWarnings > 0).length;

  return (
    <>
      <PageHeader
        title="Fechamento"
        description={`Totais do mês por funcionário. Modo: ${organization.overtimeMode === "BANK" ? "banco de horas" : "pagamento de horas extras"}.`}
        actions={
          <PeriodActions
            month={month}
            monthLabel={monthLabel}
            closed={closed}
            canClose={can(viewer.role, "period:close")}
            canReopen={can(viewer.role, "period:reopen")}
            blockedReason={blockedReason}
          />
        }
      />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <MonthNav month={month} basePath="/fechamento" />
        <div className="mb-4 flex flex-wrap gap-2">
          <a href={`/api/exportacao?mes=${month}&tipo=resumo`} className={buttonVariants({ variant: "outline" })}>
            <DownloadIcon /> Exportar resumo (CSV)
          </a>
          <a href={`/api/exportacao?mes=${month}&tipo=diario`} className={buttonVariants({ variant: "outline" })}>
            <DownloadIcon /> Exportar dia a dia (CSV)
          </a>
        </div>
      </div>

      <div className="mb-4 flex flex-col gap-2 text-sm">
        {closed ? (
          <p>
            <Badge>Fechado</Badge> em {formatDateTime(period!.closedAt)}. Os valores abaixo estão congelados.
          </p>
        ) : (
          <p className="text-muted-foreground">
            {period?.status === "REOPENED" ? "Mês reaberto. " : ""}Prévia: os valores mudam até o fechamento.
          </p>
        )}
        {!closed && pendingAdjustments > 0 ? (
          <p className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
            <AlertTriangleIcon className="size-4" />
            {pendingAdjustments} ajuste(s) pendente(s) neste mês.{" "}
            <Link href="/aprovacoes" className="underline">
              Ver aprovações
            </Link>
          </p>
        ) : null}
        {!closed && withWarnings > 0 ? (
          <p className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
            <AlertTriangleIcon className="size-4" />
            {withWarnings} funcionário(s) com avisos (falta, marcação ímpar, intervalo ou descanso). Confira antes de fechar.
          </p>
        ) : null}
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Funcionário</TableHead>
              <TableHead className="text-right">Saldo</TableHead>
              {percents.map((p) => (
                <TableHead key={p} className="text-right">
                  Extra {p}%
                </TableHead>
              ))}
              <TableHead className="text-right">A menos</TableHead>
              <TableHead className="text-right">Faltas</TableHead>
              <TableHead className="text-right">Noturno</TableHead>
              <TableHead className="text-right">Avisos</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6 + percents.length} className="py-8 text-center text-muted-foreground">
                  Nenhum funcionário neste mês.
                </TableCell>
              </TableRow>
            ) : (
              rows.map(({ user, calc }) => {
                const s = calc.summary;
                return (
                  <TableRow key={user.id}>
                    <TableCell>
                      <Link href={`/equipe/${user.id}?mes=${month}`} className="font-medium hover:underline">
                        {user.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {user.department?.name ?? "Sem setor"}
                        {!user.active ? " · inativo" : ""}
                      </p>
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right tabular-nums",
                        s.balanceMinutes > 0 && "text-emerald-700 dark:text-emerald-400",
                        s.balanceMinutes < 0 && "text-destructive",
                      )}
                    >
                      {formatBalance(s.balanceMinutes)}
                    </TableCell>
                    {percents.map((p) => (
                      <TableCell key={p} className="text-right tabular-nums">
                        {s.extraByPercent[p] ? formatDuration(s.extraByPercent[p]) : "—"}
                      </TableCell>
                    ))}
                    <TableCell className="text-right tabular-nums">{s.missingMinutes ? formatDuration(s.missingMinutes) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.unexcusedAbsences || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.nightReducedMinutes ? formatDuration(s.nightReducedMinutes) : "—"}</TableCell>
                    <TableCell className="text-right">
                      {s.daysWithWarnings ? <Badge variant="outline">{s.daysWithWarnings} dia(s)</Badge> : "—"}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
          {rows.length > 0 ? (
            <TableFooter>
              <TableRow>
                <TableCell className="font-medium">Total</TableCell>
                <TableCell className="text-right tabular-nums">{formatBalance(totals.balance)}</TableCell>
                {percents.map((p) => (
                  <TableCell key={p} className="text-right tabular-nums">
                    {totals.extra[p] ? formatDuration(totals.extra[p]) : "—"}
                  </TableCell>
                ))}
                <TableCell className="text-right tabular-nums">{formatDuration(totals.missing)}</TableCell>
                <TableCell className="text-right tabular-nums">{totals.absences || "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{formatDuration(totals.night)}</TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </div>
    </>
  );
}
