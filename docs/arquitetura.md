# Arquitetura

> Decisões técnicas do projeto. Ao mudar uma decisão, atualize este arquivo no mesmo PR e explique o motivo.

## 1. Stack

| Camada | Escolha | Motivo |
|---|---|---|
| Framework | **Next.js 16** (App Router) + **TypeScript** | React e Node no mesmo projeto. É o caso nativo da Vercel. |
| Banco | **PostgreSQL** na **Neon** (local: Docker) | Postgres serverless com integração oficial da Vercel. |
| ORM | **Prisma 7** com `@prisma/adapter-pg` | Schema tipado e migrations versionadas. O Prisma 7 exige driver adapter. |
| Autenticação | **Better Auth** (e-mail + senha) | Sessões no banco, sem autocadastro, convite e reset de senha. |
| UI | **Tailwind CSS 4** + **shadcn/ui** (base **Base UI**) | Componentes acessíveis, fáceis de personalizar com as cores da organização. |
| Formulários | **Server Actions** + `useActionState` + **Zod** | Validação no servidor com os mesmos schemas testados em unidade. |
| Arquivos | **Vercel Blob** (local: `public/uploads`) | Selfies, anexos de ajustes e logos. |
| E-mail | **Resend** (local: console) | Convites, reset de senha e notificações. |
| Testes | **Vitest** (unidade) e **Playwright** (E2E, depois) | O motor de cálculo exige cobertura alta. |
| Mobile | **PWA** responsivo | Instalável no celular sem app nativo. Acesso a câmera e GPS pelo navegador. |
| Fontes | **Geist** via pacote `geist` (local) | Não depende do Google Fonts no build. |
| Deploy | **Vercel** | Preview automático por PR. |

### 1.1 Decisões da Fase 1

- **Cache Components desligado** (`cacheComponents` em `next.config.ts`). Quase todas as telas dependem da
  sessão; com o recurso ligado, cada leitura de cookie precisaria de `<Suspense>` ou opt-out por rota.
  A renderização dinâmica padrão é mais simples. Reavaliar se surgirem páginas públicas pesadas.
- **Sem React Hook Form.** As server actions validam com Zod e devolvem erros por campo (`ActionState`).
  O hook `useServerForm` (`src/components/form.tsx`) envia via `onSubmit` para o React não limpar os
  campos quando a validação falha.
- **Convite = reset de senha.** Ao cadastrar um usuário, gravamos um token no formato do Better Auth
  (`reset-password:<token>`, validade de 7 dias). A tela `/definir-senha` atende o convite e o
  "esqueci a senha" com o mesmo endpoint; o reset cria a conta de credencial quando ela ainda não existe.
- **Perfil e status lidos do banco a cada requisição** (`getCurrentUser`), não do cookie: desativar um
  usuário ou trocar o perfil vale na hora. Desativar também apaga as sessões abertas.
- **`proxy.ts`** (antigo middleware) só faz a checagem otimista do cookie. A autorização de verdade é
  `requireUser` / `requirePermission` no servidor.
- **Identidade visual**: a cor da organização é aplicada em `:root` por um `<style>` no layout autenticado,
  para alcançar também menus e diálogos renderizados em portal. O texto sobre a cor (branco ou escuro)
  é calculado pelo contraste WCAG (`src/lib/color.ts`).
- **Logo só em PNG, JPG ou WebP** (até 1 MB). SVG ficou de fora porque pode conter scripts.

### 1.2 Decisões da Fase 2 (registro de ponto)

- **NSR sem lacunas.** Em vez de uma `SEQUENCE` (que pula números quando uma transação falha), o NSR vem
  da tabela `nsr_counter` (linha única). Cada batida faz `UPDATE ... RETURNING` nessa linha dentro da
  transação: a trava serializa as batidas e o rollback desfaz o incremento.
- **Marcações imutáveis no banco.** Triggers em `time_entries` recusam `UPDATE`, `DELETE` e `TRUNCATE`
  (migration `marcacoes_imutaveis`). A relação com usuário é `onDelete: Restrict`.
- **Hora do servidor.** `punchedAt` é `new Date()` no servidor, gravado como `timestamptz`. "Hoje",
  dia da semana e horário comercial são calculados em `America/Sao_Paulo` (`src/lib/time.ts`).
- **Horário comercial provisório.** Até as jornadas individuais (Fase 3), o aviso de "fora do horário" usa o
  horário comercial da empresa (`businessHoursStart/End`, `businessDays`). O servidor responde
  `needs-confirmation` e o cliente reenvia com a confirmação.
- **Exigências por usuário.** Os campos `punchRequire*` do usuário são `null` (segue a empresa) ou
  `true/false`. A cerca virtual implica geolocalização (`resolveRequirements`).
- **QR code rotativo.** O painel (`/painel-qr?chave=…`, público) mostra um QR com
  `/ponto?qr=<token>`. O token é um HMAC do segredo da empresa sobre janelas de 60 s, e o servidor aceita a
  janela atual e as duas anteriores. A chave do painel também é derivada do segredo; "gerar novo link"
  troca o segredo e invalida o painel. O login preserva o destino em `?next` (validado por `safeNext`).
- **Selfie privada.** Capturada ao vivo com `getUserMedia` (sem galeria), JPEG de até 640 px. Gravada no
  Vercel Blob com `access: "private"` (local: `storage/private`, fora de `public/`). Só é servida por
  `/api/marcacoes/[id]/selfie`, que confere a permissão e responde com `no-store`.
- **Escopo da equipe.** `teamScope` (`src/server/team.ts`): RH e Admin veem todos; o gestor vê os setores
  que gerencia. Fora do escopo, as páginas respondem 404.
- **Formulários com `method="post"`.** Formulários enviados por JavaScript declaram `method="post"`: se
  o usuário enviar antes da hidratação, os campos (inclusive a senha no login) não vão para a URL.

### 1.3 Decisões da Fase 3 (jornadas)

- **Jornada é um modelo reutilizável** (`WorkSchedule`): `WEEKLY` (períodos por dia da semana) ou
  `CYCLE` (N dias contados a partir de `cycleStartDate`, ex.: 12x36). Os períodos ficam em JSON validado
  por Zod (`scheduleSchema`): até 4 por dia, em ordem, sem sobreposição; término <= início atravessa a
  meia-noite (só o último período do dia); início = término é um turno de 24h.
- **Histórico de jornadas** (`ScheduleAssignment`): vale a atribuição com a maior data de início <= dia.
  Atribuições que já começaram não podem ser removidas (só as agendadas).
- **Jornada em uso não muda de horário.** Alterar períodos mudaria a carga prevista de dias passados.
  Para mudar, o admin duplica a jornada e atribui a nova versão a partir de uma data.
- **Feriados valem para a empresa toda** (uma organização, sem filiais). São folga, exceto nas jornadas
  com `worksOnHolidays`. A importação calcula os feriados nacionais do ano (Páscoa pelo algoritmo de
  Meeus) e, opcionalmente, Carnaval e Corpus Christi.
- **Aviso de batida fora do horário** usa a jornada do dia (e a de ontem, para o turno noturno) com a
  margem `scheduleWarningMarginMinutes`; sem jornada atribuída, usa o horário comercial. O campo
  `outsideBusinessHours` da marcação significa "fora do horário previsto" nos dois casos.
- **Tolerância** (`tolerancePerPunchMinutes`, `toleranceDailyMinutes`) fica na organização, com o padrão da
  CLT (5 e 10 min). Ela é usada pelo cálculo de horas (Fase 5).
- **Quem atribui jornada:** Admin e RH (quem cadastra funcionários). Criar e editar jornadas, feriados e
  tolerância é só do Admin (`schedules:manage`).

### 1.4 Decisões da Fase 4 (ajustes)

- **Ajuste é tratamento, não edição.** `AdjustmentRequest` aprovado entra no cálculo por cima das marcações
  (`effectivePunches` em `src/lib/adjustments.ts`): inclusão vira marcação tratada; correção desconsidera a
  marcação original (que continua visível, riscada) e inclui o horário correto; abono marca o dia ou o período.
- **Fluxo:** `PENDING_MANAGER` → `PENDING_HR` → `APPROVED`; rejeição em qualquer etapa (com comentário
  obrigatório) → `REJECTED`; o solicitante cancela enquanto pendente → `CANCELLED`. Setor sem gestor começa
  em `PENDING_HR`. Cada decisão gera um `AdjustmentReview`.
- **Quem decide:** etapa do gestor = gestor do setor do solicitante (ou Admin); etapa do RH = RH (ou Admin).
  Autoaprovação não é bloqueada (decisão do produto, revisitável).
- **Concorrência:** a decisão usa `updateMany where status = <status lido>`; se outra pessoa decidiu antes,
  nada muda e o usuário vê o aviso.
- **Reenvio** cria uma nova solicitação com `previousRequestId`; cada rejeitada pode ser reenviada uma vez.
- **Limites:** inclusão/correção não podem ser para o futuro; abono até 60 dias à frente e no máximo 31 dias;
  o limite de 8 marcações por dia conta ajustes pendentes e aprovados.
- **Anexos privados** (imagem ou PDF até 5 MB), servidos por `/api/ajustes/[id]/anexo` com checagem de acesso
  e `no-store`.
- **Notificações** (`Notification`) no sistema e por e-mail, enviadas depois do commit da transação; falha no
  e-mail não desfaz a ação. Os textos do e-mail passam por escape de HTML.

### 1.5 Decisões da Fase 5 (cálculos)

- **Motor puro** em `src/lib/calc.ts`: sem banco, testável. As regras estão em `docs/calculos.md`.
- **Atribuição de marcações por proximidade da jornada** (até 6 h), para o turno noturno contar no dia em que começou.
- **Mês fechado é congelado**: `MonthlySummary` guarda o resultado (JSON) e é ele que aparece depois do fechamento,
  mesmo que jornadas, feriados ou regras mudem. Reabrir apaga e o próximo fechamento recalcula.
- **Banco de horas como razão mensal**: `HourBankEntry` guarda o saldo líquido de cada mês fechado; o saldo, a
  compensação (mais antigo primeiro) e o vencimento são calculados na leitura (`bankStatus`).
- **Mês atual é prévia**, calculado a cada acesso. Hoje fica "em andamento" até o fim da jornada prevista.
- Novas permissões: `period:close` (RH e Admin) e `period:reopen` (Admin).
- Banco local na porta **5434** (a 5433 conflitava com outro projeto na máquina de desenvolvimento).

### 1.6 Decisões da Fase 6 (painel e exportação)

- **Painel no Início**, sem rota nova: cada perfil vê o que lhe cabe (cartões pessoais para quem bate ponto;
  "Agora" e "Mês até agora" para gestor, RH e Admin, no escopo de `teamScope`). Atualiza a cada minuto
  (`AutoRefresh`, `router.refresh()`).
- **Situação de agora** (`todayStatus` em `src/lib/dashboard.ts`, pura e testada): marcações ímpares = em jornada;
  pares com período por vir = em intervalo; sem marcação depois do início + tolerância = atrasado. O turno noturno
  de ontem que ainda não terminou conta como hoje.
- **Exportação CSV** em `/api/exportacao?mes=&tipo=resumo|diario` (RH e Admin), a partir do Fechamento: separador
  `;`, BOM UTF-8 e horas decimais com vírgula, para abrir direto no Excel e importar na folha. Mês fechado exporta os
  valores congelados. Células que começam com `= + - @` (exceto números) recebem `'` para evitar injeção de fórmula.
  Cada exportação fica na auditoria.

## 2. Convenções

- **Código** (variáveis, funções, tabelas, rotas de API) em **inglês**.
- **Interface, rotas visíveis, documentação, commits e PRs** em **português** (`/usuarios`, `/setores`…).
- Commits no padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br/): `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`.
- Branches: `main` protegida; uma branch por funcionalidade (`feat/…`, `fix/…`, `docs/…`); integração só via PR.
- Toda mudança relevante entra no `CHANGELOG.md`.
- Regras de negócio ficam em `src/server/*` e lançam `DomainError` (mensagem para o usuário + campo).
  As actions convertem com `toActionState`.

## 3. Princípios de domínio

1. **Marcação é imutável.** A tabela de marcações só recebe `INSERT`. Ajustes são registros separados que
   prevalecem sobre a marcação no cálculo.
2. **Hora do servidor.** O horário da batida vem do servidor/banco, nunca do cliente.
   Armazenamento em `timestamptz` (UTC); exibição em `America/Sao_Paulo`.
3. **NSR** gerado por uma `SEQUENCE` do Postgres, dentro da mesma transação da marcação.
4. **Permissões no servidor.** Toda checagem de perfil acontece no servidor (server actions/rotas).
   A interface apenas esconde o que o usuário não pode usar. A matriz fica em `src/lib/permissions.ts`.
5. **Auditoria** em todas as escritas relevantes, gravada na mesma transação da mudança.

## 4. Modelo de dados

Implementado (`prisma/schema.prisma`):

```
Organization       registro único: nome, razão social, CNPJ/CPF, logo, cor principal,
                   validações padrão da batida, horário comercial, segredo do QR
User               nome, e-mail, perfil (ADMIN | HR | MANAGER | EMPLOYEE), setor, ativo,
                   exceções das validações da batida
Department         nome, gestor (User com perfil MANAGER)
AllowedLocation    local permitido da cerca virtual: nome, lat, lng, raio, ativo
WorkSchedule       jornada: tipo (semanal | ciclo), períodos (JSON), início do ciclo, trabalha em feriados
ScheduleAssignment histórico de jornadas do funcionário: jornada, data de início
Holiday            feriado: data, nome, abrangência (nacional, estadual, municipal)
AdjustmentRequest  solicitação de ajuste: tipo, status, dia(s), horário pedido, marcação corrigida,
                   período do abono, justificativa, anexo, reenvio de
AdjustmentReview   decisão por etapa (gestor | RH): revisor, aprovação/rejeição, comentário
Notification       notificação do usuário: título, texto, link, lida em
PayPeriod          fechamento do mês: status (fechado | reaberto), quem fechou, quando
MonthlySummary     resultado do mês do funcionário, congelado no fechamento (JSON)
HourBankEntry      movimento do banco de horas do mês: minutos (+/-), validade do crédito
TimeEntry          marcação imutável: NSR, usuário, horário, localização, local, selfie, QR,
                   fora do horário, IP, user agent
NsrCounter         contador do NSR (linha única)
AuditLog           autor, ação, entidade, antes/depois, IP, user agent, data
Session, Account, Verification   tabelas do Better Auth
```

Planejado para as próximas fases:

```
```

## 5. Estrutura de pastas

```
prisma/               schema, migrations e seed
src/
  app/
    (auth)/           login, esqueci-senha, definir-senha
    (app)/            telas autenticadas: inicio, ponto, ajustes, aprovacoes, notificacoes, equipe, fechamento,
                      usuarios, setores, jornadas, configuracoes, auditoria
    painel-qr/        painel público do QR code (tablet/monitor na empresa)
    api/auth/         endpoint do Better Auth
    api/marcacoes/    selfie das marcações (com checagem de permissão)
    api/ajustes/      anexo das solicitações de ajuste (com checagem de permissão)
    api/exportacao/   CSV para a folha de pagamento (RH e Admin)
  components/
    ui/               componentes do shadcn/ui
    app-shell/        barra lateral, menu do celular e itens de navegação
    brand/            marca Pontual
    timesheet/        marcações agrupadas por dia e navegação por mês
  generated/prisma/   cliente gerado pelo Prisma (não versionado)
  lib/                código compartilhado e testável: permissões, validação, cores, fuso horário,
                      regras da batida (cerca virtual, horário comercial), token do QR, jornadas, feriados,
                      motor de cálculo de horas (calc.ts)
  server/             regras de negócio e acesso a dados (somente servidor)
    auth/             configuração do Better Auth e helpers de sessão
  proxy.ts            redirecionamento otimista para o login
docs/                 documentação
```
