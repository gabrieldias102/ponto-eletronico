import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { Badge } from "@/components/ui/badge";
import { formatDuration } from "@/lib/calc";
import { TODAY_STATUS_LABELS, TODAY_STATUS_ORDER, type TodayStatus } from "@/lib/dashboard";
import { formatShortTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { TeamMemberToday } from "@/server/dashboard";

const STATUS_STYLES: Partial<Record<TodayStatus, string>> = {
  LATE: "border-transparent bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  WORKING: "border-transparent bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  ON_BREAK: "border-transparent bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  ABSENCE: "border-transparent bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
};

type Totals = {
  people: number;
  extraMinutes: number;
  missingMinutes: number;
  unexcusedAbsences: number;
  nightReducedMinutes: number;
  peopleWithWarnings: number;
};

function Metric({ label, value, href }: { label: string; value: string; href?: string }) {
  const body = (
    <div className={cn("rounded-lg border p-3", href && "transition-colors hover:bg-muted/50")}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function TeamDashboard({
  members,
  totals,
  canClose,
}: {
  members: TeamMemberToday[];
  totals: Totals | null;
  canClose: boolean;
}) {
  const groups = TODAY_STATUS_ORDER.map((status) => ({ status, people: members.filter((m) => m.status === status) })).filter(
    (g) => g.people.length > 0,
  );

  return (
    <div className="mt-10 flex flex-col gap-8">
      <AutoRefresh afterMs={60_000} />

      <section>
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Agora</h2>
          <span className="text-xs text-muted-foreground">Atualiza a cada minuto</span>
        </div>
        {members.length === 0 ? (
          <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">Nenhum funcionário na sua equipe.</p>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap gap-2">
              {groups.map((g) => (
                <Badge key={g.status} variant="secondary" className={cn("text-sm", STATUS_STYLES[g.status])}>
                  {TODAY_STATUS_LABELS[g.status]}: {g.people.length}
                </Badge>
              ))}
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {groups.map((g) => (
                <div key={g.status} className="rounded-lg border">
                  <p className="border-b px-3 py-2 text-sm font-medium">
                    {TODAY_STATUS_LABELS[g.status]} ({g.people.length})
                  </p>
                  <ul className="divide-y">
                    {g.people.map((m) => (
                      <li key={m.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                        <Link href={`/equipe/${m.id}`} className="min-w-0 truncate hover:underline">
                          {m.name}
                          {m.department ? <span className="text-muted-foreground"> · {m.department}</span> : null}
                        </Link>
                        {m.lastPunch ? (
                          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                            última {formatShortTime(new Date(m.lastPunch))}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {totals ? (
        <section>
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">Mês até agora</h2>
            <span className="text-xs text-muted-foreground">{totals.people} funcionário(s), prévia</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Metric label="Horas extras" value={formatDuration(totals.extraMinutes)} />
            <Metric label="Horas a menos" value={formatDuration(totals.missingMinutes)} />
            <Metric label="Faltas sem abono" value={String(totals.unexcusedAbsences)} />
            <Metric label="Adicional noturno" value={formatDuration(totals.nightReducedMinutes)} />
            <Metric
              label="Pessoas com avisos"
              value={String(totals.peopleWithWarnings)}
              href={canClose ? "/fechamento" : "/equipe"}
            />
          </div>
        </section>
      ) : null}
    </div>
  );
}
