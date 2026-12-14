"use client";

import { useState } from "react";
import { Field, NativeSelect, SubmitButton, useServerForm } from "@/components/form";
import { Input } from "@/components/ui/input";
import { saveCalcSettings } from "../actions";

type Props = {
  values: {
    overtimeWeekdayPercent: number;
    overtimeRestDayPercent: number;
    overtimeMode: "BANK" | "PAY";
    hourBankValidityMonths: number;
  };
};

export function CalcSettingsForm({ values }: Props) {
  const { state, errors, pending, onSubmit } = useServerForm(saveCalcSettings);
  const [mode, setMode] = useState(values.overtimeMode);

  return (
    <form method="post" onSubmit={onSubmit} className="flex max-w-xl flex-col gap-6">
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 text-lg font-semibold">Horas extras</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Dias úteis (%)" htmlFor="overtimeWeekdayPercent" error={errors.overtimeWeekdayPercent}>
            <Input id="overtimeWeekdayPercent" name="overtimeWeekdayPercent" type="number" min={50} max={300} defaultValue={values.overtimeWeekdayPercent} required />
          </Field>
          <Field label="Domingos e feriados (%)" htmlFor="overtimeRestDayPercent" error={errors.overtimeRestDayPercent}>
            <Input id="overtimeRestDayPercent" name="overtimeRestDayPercent" type="number" min={50} max={300} defaultValue={values.overtimeRestDayPercent} required />
          </Field>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 text-lg font-semibold">Saldo de horas</legend>
        <Field
          label="O que fazer com o saldo do mês"
          htmlFor="overtimeMode"
          hint={
            mode === "BANK"
              ? "No fechamento, o saldo do mês (positivo ou negativo) vai para o banco de horas, compensando os créditos mais antigos."
              : "No fechamento, as horas extras ficam para pagamento e as horas a menos para desconto, sem banco."
          }
        >
          <NativeSelect id="overtimeMode" name="overtimeMode" value={mode} onChange={(e) => setMode(e.target.value as "BANK" | "PAY")}>
            <option value="BANK">Banco de horas</option>
            <option value="PAY">Pagar horas extras e descontar horas a menos</option>
          </NativeSelect>
        </Field>
        {mode === "BANK" ? (
          <Field
            label="Validade dos créditos (meses)"
            htmlFor="hourBankValidityMonths"
            error={errors.hourBankValidityMonths}
            hint="Acordo individual: até 6 meses (CLT art. 59, §5º). Acordo ou convenção coletiva: até 12 meses."
          >
            <Input id="hourBankValidityMonths" name="hourBankValidityMonths" type="number" min={1} max={12} defaultValue={values.hourBankValidityMonths} className="sm:w-48" required />
          </Field>
        ) : (
          <input type="hidden" name="hourBankValidityMonths" value={values.hourBankValidityMonths} />
        )}
      </fieldset>

      <p className="text-xs text-muted-foreground">
        Mudanças valem para os meses ainda não fechados. O adicional noturno segue a CLT (22h às 5h, hora de 52min30s).
      </p>

      {state.message && !state.ok ? <p className="text-sm text-destructive">{state.message}</p> : null}
      <div>
        <SubmitButton pending={pending} pendingText="Salvando…">
          Salvar
        </SubmitButton>
      </div>
    </form>
  );
}
