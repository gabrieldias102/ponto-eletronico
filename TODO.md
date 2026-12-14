# TODO

Itens planejados que **não** fazem parte do escopo atual. Ao concluir um item, marque-o e cite o PR.

## Fases

- [x] **Fase 1 — Base**: setup, autenticação, perfis, setores, cadastro de usuários, configurações, identidade visual (branch `feat/fase-1-base`)
- [x] **Fase 2 — Ponto**: batidas com NSR, aviso fora do horário, validações configuráveis (branch `feat/fase-2-ponto`)
- [x] **Fase 3 — Jornadas**: escalas, feriados, tolerância (branch `feat/fase-3-jornadas`)
- [x] **Fase 4 — Ajustes**: solicitação, aprovação em duas etapas, notificações (branch `feat/fase-4-ajustes`)
- [x] **Fase 5 — Cálculos** (branch `feat/fase-5-calculos`; regras em `docs/calculos.md`)
- [x] **Fase 6 — Dashboard e exportação** (branch `feat/fase-6-painel`)
- [ ] **Fase 7 — Portaria 671** (ver abaixo)
- [ ] **Fase 8 — Espelho de ponto em PDF**

## Melhorias levantadas na Fase 6

- [ ] Exportar em .xlsx nativo e em layouts específicos de sistemas de folha
- [ ] Painel: filtro por setor para RH/Admin e histórico de atrasos por funcionário
- [ ] Desempenho: o painel calcula o mês de cada funcionário a cada acesso; com muitas pessoas, guardar cache por dia

## Cálculos — pendências após a Fase 5

- [ ] Atualizar o Next.js: a versão 16.4.2 tem vulnerabilidade conhecida (o build passou a alertar)
- [ ] Prorrogação do horário noturno após as 5h (Súmula 60 TST)
- [ ] Feriado trabalhado em 12x36 pago em dobro (Súmula 444 TST)
- [ ] Faixas de hora extra (ex.: 50% nas 2 primeiras horas, 70% depois)
- [ ] Ajuste manual do banco de horas (compensação/pagamento lançado pelo RH)
- [ ] Testes de integração do fechamento com banco de dados

## Cálculos (planejamento original da Fase 5)

- [ ] Motor de cálculo isolado e coberto por testes (`src/server/calculations/`)
- [ ] Horas trabalhadas por dia, a partir das marcações + ajustes aprovados
- [ ] Atrasos e saídas antecipadas, respeitando a tolerância configurada
- [ ] Faltas (dia previsto na jornada, sem marcação e sem abono)
- [ ] Horas extras com percentuais configuráveis (ex.: 50% dia útil, 100% domingo/feriado)
- [ ] Banco de horas: saldo, validade e regras de compensação configuráveis
- [ ] Adicional noturno (22h às 5h) com hora noturna reduzida (52min30s)
- [ ] Jornadas que atravessam a meia-noite
- [ ] Intervalo intrajornada e interjornada (alertas de descumprimento)
- [ ] Feriados aplicados conforme a abrangência (nacional, estadual, municipal)
- [ ] Fechamento de período (congelar cálculos de um mês)

## Portaria MTE 671/2021 (Fase 7)

- [ ] Validar requisitos com jurídico/contabilidade
- [ ] Registro do software no **INPI**
- [ ] **Atestado Técnico e Termo de Responsabilidade** do fabricante do programa
- [ ] **Comprovante de registro de ponto** a cada marcação, disponível ao funcionário (download/e-mail)
- [ ] **Assinatura digital** do comprovante com certificado **ICP-Brasil** (e-CNPJ da organização)
- [ ] Gerenciamento seguro do certificado (armazenamento, senha, renovação)
- [ ] Geração do **AFD** (Arquivo Fonte de Dados) no layout oficial
- [ ] Geração do **AEJ** (Arquivo Eletrônico de Jornada) no layout oficial
- [ ] Assinatura digital dos arquivos AFD e AEJ
- [ ] Sincronização com a hora legal brasileira (documentar fonte e monitorar desvio)
- [ ] Revisar se o NSR e a imutabilidade das marcações atendem aos layouts oficiais
- [ ] Identificação do empregador (CNPJ/CPF, razão social, local) nas configurações

## Relatórios

- [x] Exportação para folha de pagamento (CSV) — Fase 6
- [ ] Espelho de ponto mensal em PDF (Fase 8)

## Decisões pendentes

- [x] Nome, logo e favicon do aplicativo: **Pontual**
- [ ] Autoaprovação: quem aprova o ajuste de um gestor do próprio setor, ou de alguém do RH
- [ ] Política de retenção de selfies e anexos (LGPD)

## Melhorias levantadas na Fase 4

- [ ] Aprovação em lote na fila de aprovações
- [ ] Preferências de notificação por e-mail (ex.: resumo diário para gestores)
- [ ] Notificação em tempo real (hoje o contador atualiza ao navegar)
- [ ] Destacar no menu "Aprovações" (e não "Meus ajustes") quando o aprovador abre a solicitação de outra pessoa
- [ ] Lembrete de solicitações pendentes há mais de N dias

## Melhorias levantadas na Fase 3

- [ ] Mostrar a jornada prevista e as folgas no Ponto da equipe e no histórico
- [ ] Atribuir jornada em lote (por setor ou seleção de funcionários)
- [ ] Feriados por local (se a empresa passar a ter filiais em cidades diferentes)
- [ ] Intervalo intrajornada flexível (ex.: 1h de almoço em qualquer horário entre 11h e 14h)

## Melhorias levantadas na Fase 2

- [ ] Testes de integração com banco (NSR concorrente, limite diário, escopo da equipe, trigger de imutabilidade)
- [ ] Política de retenção e exclusão de selfies (LGPD); depende de definição jurídica
- [ ] Opção de QR code impresso (estático) para locais sem tela, com a ressalva de segurança
- [ ] Localização simulada (mock location) não é detectável no navegador; avaliar app nativo se necessário
- [ ] Comprovante de cada marcação (Portaria 671, Fase 7)

## Melhorias levantadas na Fase 1

- [ ] Ícones PNG do PWA (192/512 px e `apple-icon` para iOS); hoje só há o `icon.svg`
- [ ] Testes E2E (Playwright) dos fluxos de login, convite e cadastro
- [ ] Apagar do Blob o logo antigo ao trocar ou remover o logo
- [ ] Ao definir a senha com outra sessão aberta no navegador, encerrar essa sessão antes de ir para o login
- [ ] Revisar limites de tentativa de login (rate limit do Better Auth) para produção
- [ ] Modo escuro (os tokens já existem no `globals.css`)
