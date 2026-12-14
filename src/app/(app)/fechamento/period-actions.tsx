"use client";

import { useTransition } from "react";
import { LockIcon, LockOpenIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { closeMonthAction, reopenMonthAction } from "./actions";

export function PeriodActions({
  month,
  monthLabel,
  closed,
  canClose,
  canReopen,
  blockedReason,
}: {
  month: string;
  monthLabel: string;
  closed: boolean;
  canClose: boolean;
  canReopen: boolean;
  blockedReason: string | null;
}) {
  const [pending, start] = useTransition();
  const run = (action: () => Promise<{ ok?: boolean; message?: string }>) =>
    start(async () => {
      const r = await action();
      if (r.ok) toast.success(r.message);
      else toast.error(r.message);
    });

  if (closed) {
    return canReopen ? (
      <Button
        variant="outline"
        size="lg"
        disabled={pending}
        onClick={() => {
          if (!confirm(`Reabrir ${monthLabel}? Os totais congelados e os movimentos do banco deste mês serão recalculados no próximo fechamento.`)) return;
          run(() => reopenMonthAction(month));
        }}
      >
        <LockOpenIcon /> Reabrir mês
      </Button>
    ) : null;
  }

  if (!canClose) return null;
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        size="lg"
        disabled={pending || blockedReason !== null}
        onClick={() => {
          if (!confirm(`Fechar ${monthLabel}? Os totais serão congelados, o saldo irá para o banco de horas e novos ajustes neste mês serão bloqueados.`)) return;
          run(() => closeMonthAction(month));
        }}
      >
        <LockIcon /> {pending ? "Fechando…" : "Fechar mês"}
      </Button>
      {blockedReason ? <p className="text-xs text-muted-foreground">{blockedReason}</p> : null}
    </div>
  );
}
