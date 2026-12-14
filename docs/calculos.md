# Cálculo de horas

> Regras implementadas em `src/lib/calc.ts` (funções puras, testadas em `src/lib/calc.test.ts`) e carregadas
> do banco em `src/server/calculations.ts`. Ao mudar uma regra, atualize este documento no mesmo PR.
>
> ⚠️ Estas regras seguem a CLT e súmulas do TST de forma geral. Acordos e convenções coletivas podem mudar
> percentuais, tolerâncias e o banco de horas: valide com o jurídico/contabilidade da empresa.

## 1. Dados de entrada

Para cada dia do mês:

- **Jornada prevista**: períodos da jornada vigente no dia (`ScheduleAssignment`). Feriado vira folga, exceto
  nas jornadas que trabalham em feriados. Dia sem jornada atribuída tem previsto zero ("sem jornada").
- **Marcações efetivas**: marcações originais não corrigidas + horários de ajustes aprovados
  (`effectivePunches`). A marcação original nunca é alterada.
- **Abonos aprovados**: dia inteiro ou janela de horário.

## 2. A que dia pertence cada marcação

A marcação vai para o dia do **período previsto mais próximo** (até 6 h de distância). Sem período próximo,
vai para o dia local. Assim, a saída das 07:00 de um turno das 19:00 às 07:00 conta no dia em que o turno começou.

## 3. Cálculo do dia

| Item | Regra |
|---|---|
| Trabalhado | Soma dos pares entrada/saída, em ordem. Marcação ímpar: o par incompleto não conta e o dia recebe aviso. |
| Previsto | Soma dos períodos, menos o abono (dia inteiro zera; janela desconta a sobreposição). |
| Tolerância | CLT art. 58, §1º: se **cada** marcação variar até 5 min **e** a soma do dia até 10 min, o saldo é zero. Passou de qualquer limite, conta o tempo todo (Súmula 366 TST). Só se aplica quando há um par de marcações para cada período previsto. |
| Saldo | Trabalhado − previsto (zero se dentro da tolerância). |
| Atraso / saída antecipada | Diferença para o início/fim de cada período, quando fora da tolerância. |
| Hora extra | Saldo positivo. Percentual de dia útil, ou de domingo/feriado (configuráveis; mínimo legal 50%). |
| Horas a menos | Saldo negativo. Dia previsto sem nenhuma marcação e sem abono = **falta**. |
| Adicional noturno | Tempo trabalhado entre 22h e 5h (CLT art. 73). Mostrado em horas de relógio e convertido pela hora reduzida de 52min30s (× 60/52,5). |
| Intervalo intrajornada | Aviso se o dia passa de 6 h sem pausa de pelo menos 1 h (CLT art. 71). |
| Descanso entre jornadas | Aviso se houver menos de 11 h entre a última marcação de um dia e a primeira do seguinte (CLT art. 66). |

**Dia em andamento:** hoje, antes do fim da jornada prevista, não conta falta nem horas a menos.

## 4. Mês e fechamento

- O resumo soma os dias: previsto, trabalhado, saldo, horas extras por percentual, horas a menos, faltas,
  dias abonados, adicional noturno e dias com aviso.
- **Fechamento** (RH ou Admin): só para meses já terminados e sem ajustes pendentes. Congela o resumo de cada
  funcionário (`MonthlySummary`) e bloqueia novos ajustes e aprovações em datas do mês.
- **Reabrir** (só Admin): apaga os resumos congelados e os movimentos do banco do mês; o próximo fechamento recalcula.

## 5. Modo de pagamento

Configurável em Jornadas → Cálculo:

- **Banco de horas** (padrão): no fechamento, o saldo do mês vira um movimento do banco (`HourBankEntry`), 1:1.
  - Crédito vale até o último dia do mês de vencimento (validade padrão: 6 meses, CLT art. 59, §5º).
  - Débito consome os créditos mais antigos ainda válidos; crédito novo quita primeiro o débito em aberto.
  - Crédito vencido sem compensação aparece como "a pagar como hora extra".
- **Pagamento**: horas extras (por percentual) e horas a menos ficam no resumo do mês para a folha; sem banco.

## 6. Fora do escopo (por enquanto)

- **DSR** (descanso semanal remunerado) e reflexos: cálculo de folha. As faltas sem abono ficam marcadas para isso.
- Prorrogação do horário noturno após as 5h (Súmula 60 TST).
- Pagamento em dobro do feriado trabalhado em escala 12x36 (Súmula 444 TST): hoje só a hora **extra** em feriado
  sai com o percentual de descanso.
- Faixas de hora extra (ex.: 50% nas 2 primeiras, 70% depois).
