import type { Metadata } from "next";
import Link from "next/link";
import { Building2Icon, ClipboardCheckIcon, ClockIcon, PiggyBankIcon, TrendingUpIcon, UsersIcon } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { can, ROLE_LABELS } from "@/lib/permissions";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { entriesOfDay } from "@/server/time-entries";
import { formatShortTime } from "@/lib/time";
import { MAX_PUNCHES_PER_DAY } from "@/lib/punch-rules";
import { formatBalance } from "@/lib/calc";
import { monthKey } from "@/lib/time";
import { cn } from "@/lib/utils";
import { pendingCountForReviewer } from "@/server/adjustments";
import { hourBankFor, monthFor } from "@/server/calculations";
import { teamMonthTotals, teamToday } from "@/server/dashboard";
import { getOrganization } from "@/server/organization";
import { TeamDashboard } from "./team-dashboard";

export const metadata: Metadata = { title: "Início" };

export default async function HomePage() {
  const user = await requireUser();
  const firstName = user.name.split(" ")[0];

  const showsUsers = can(user.role, "users:manage");
  const showsDepartments = can(user.role, "departments:manage");
  const punches = can(user.role, "punch:own");
  const showsDashboard = can(user.role, "dashboard:view");
  const reviews = can(user.role, "adjustment:review:manager") || can(user.role, "adjustment:review:hr");
  const [today, myMonth, myBank, organization, pendingApprovals, team, teamTotals, activeUsers, departments, departmentsWithoutManager] = await Promise.all([
    punches ? entriesOfDay(user.id) : [],
    punches ? monthFor(user.id, monthKey(new Date())) : null,
    punches ? hourBankFor(user.id) : null,
    getOrganization(),
    reviews ? pendingCountForReviewer(user) : 0,
    showsDashboard ? teamToday(user) : [],
    showsDashboard ? teamMonthTotals(user) : null,
    showsUsers ? db.user.count({ where: { active: true } }) : 0,
    showsDepartments ? db.department.count() : 0,
    showsDepartments ? db.department.count({ where: { managerId: null } }) : 0,
  ]);

  return (
    <>
      <PageHeader title={`Olá, ${firstName}!`} description={`Você está como ${ROLE_LABELS[user.role]}.`} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {punches ? (
          <Link href="/ponto">
            <Card className="h-full transition-colors hover:bg-muted/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ClockIcon className="size-4" /> Registrar ponto
                </CardTitle>
                <CardDescription>
                  Hoje: {today.length} de {MAX_PUNCHES_PER_DAY} marcações
                </CardDescription>
              </CardHeader>
              <CardContent>
                {today.length > 0 ? (
                  <>
                    <span className="text-3xl font-semibold tabular-nums">{formatShortTime(today.at(-1)!.punchedAt)}</span>
                    <span className="ml-2 text-sm text-muted-foreground">última marcação</span>
                  </>
                ) : (
                  <span className="text-sm text-muted-foreground">Nenhuma marcação hoje</span>
                )}
              </CardContent>
            </Card>
          </Link>
        ) : null}

        {myMonth ? (
          <Link href="/ponto/historico">
            <Card className="h-full transition-colors hover:bg-muted/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUpIcon className="size-4" /> Meu mês
                </CardTitle>
                <CardDescription>Saldo até agora (prévia)</CardDescription>
              </CardHeader>
              <CardContent
                className={cn(
                  "text-3xl font-semibold tabular-nums",
                  myMonth.summary.balanceMinutes > 0 && "text-emerald-700 dark:text-emerald-400",
                  myMonth.summary.balanceMinutes < 0 && "text-destructive",
                )}
              >
                {formatBalance(myMonth.summary.balanceMinutes)}
              </CardContent>
            </Card>
          </Link>
        ) : null}

        {myBank && organization.overtimeMode === "BANK" ? (
          <Link href="/ponto/historico">
            <Card className="h-full transition-colors hover:bg-muted/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <PiggyBankIcon className="size-4" /> Banco de horas
                </CardTitle>
                <CardDescription>Saldo dos meses fechados</CardDescription>
              </CardHeader>
              <CardContent className="text-3xl font-semibold tabular-nums">{formatBalance(myBank.balanceMinutes)}</CardContent>
            </Card>
          </Link>
        ) : null}

        {reviews ? (
          <Link href="/aprovacoes">
            <Card className="h-full transition-colors hover:bg-muted/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ClipboardCheckIcon className="size-4" /> Aprovações
                </CardTitle>
                <CardDescription>Ajustes aguardando sua decisão</CardDescription>
              </CardHeader>
              <CardContent className="text-3xl font-semibold tabular-nums">{pendingApprovals}</CardContent>
            </Card>
          </Link>
        ) : null}

        {showsUsers ? (
          <Link href="/usuarios">
            <Card className="h-full transition-colors hover:bg-muted/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <UsersIcon className="size-4" /> Usuários
                </CardTitle>
                <CardDescription>Usuários ativos</CardDescription>
              </CardHeader>
              <CardContent className="text-3xl font-semibold tabular-nums">{activeUsers}</CardContent>
            </Card>
          </Link>
        ) : null}

        {showsDepartments ? (
          <Link href="/setores">
            <Card className="h-full transition-colors hover:bg-muted/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Building2Icon className="size-4" /> Setores
                </CardTitle>
                <CardDescription>
                  {departmentsWithoutManager > 0
                    ? `${departmentsWithoutManager} sem gestor`
                    : "Todos com gestor definido"}
                </CardDescription>
              </CardHeader>
              <CardContent className="text-3xl font-semibold tabular-nums">{departments}</CardContent>
            </Card>
          </Link>
        ) : null}
      </div>

      {showsDashboard ? (
        <TeamDashboard members={team} totals={teamTotals} canClose={can(user.role, "period:close")} />
      ) : null}
    </>
  );
}
