# Manutenção diária — 2026-12-23

## Resumo
- **Status:** 🟡 duas correções pequenas na tela, prontas para você revisar a branch. Nada está quebrado em produção (`ff6a54f`).
- **Branch:** `manutencao/2026-12-23` (worktree `../NAVAL-manutencao-2026-12-23`)
  - `c3320d0`: a lista de Bloqueios agora alcança o último dia que o formulário aceita (hoje + 365).
  - `f77be01`: a janela de cancelamento não fecha mais enquanto mostra "Cancelando...", então o dono não perde o link do WhatsApp.
  - Verificação: 662 testes do backend; lint, 519 testes e build do frontend. Tudo passou.
- **Decisões suas:**
  1. **Pix Automático do Asaas:** desde 29/10/2026, as assinaturas Pix novas oferecem o Pix Automático por padrão, e o NAVAL não trata isso. Ou desligamos a oferta (`pixAutomaticAuthorizationMode: 'DISABLED'`, mudança pequena), ou testamos no sandbox para passar a suportar.
  2. **Chave do Supabase no servidor:** confira no painel se a chave secreta começa com `sb_secret_` e a pública com `sb_publishable_`. As chaves antigas `service_role` e `anon` serão desligadas no início de 2027.
  3. **Pendências que continuam do dia 22:**
     - Asaas: aprovação dos reembolsos e os eventos de reembolso no webhook;
     - e-mail ao dono quando um reembolso aguarda aprovação;
     - proteção contra senhas vazadas no Supabase Auth;
     - atualizações menores de dependências.

---

## Leitura — 2026-12-23

### O que mudou
Três commits de frontend (mais dois merges) nas últimas 26 h, todos em `master` e iguais a `origin/master` (`ff6a54f`). O CI passou nos dois merges de hoje. O período também inclui a correção de reembolso de ontem (`91c0ce2`, `6202255`), já revisada no relatório de 22/12, e o próprio relatório.

- `14cb42c`: página Barbearia → Bloqueios, que lista os próximos 12 meses agrupados por dia, cria e remove bloqueios (`ScheduleBlocks/index.jsx`, `App.jsx`, `Sidebar.jsx`).
- `d66be4c`: cancelar um agendamento abre um diálogo com motivo opcional e, depois do cancelamento, um link de WhatsApp; o botão "Bloquear horário" saiu da Agenda (`Agenda/CancelAppointmentDialog.jsx`, `Agenda/index.jsx`, `utils/calendarEvent.js`).
- `9f17ef2`: o bloqueio pode ser de um horário, um dia inteiro ou vários dias (até 31) (`Agenda/BlockDialog.jsx`).

Não há mudança no backend, em migrations ou em RLS nos commits de hoje. O working tree só tem `.mcp.json` não rastreado.

### Sinais de risco no que mudou
Os caminhos são relativos a `apps/frontend/src/`. Os dois riscos são de baixo impacto.

- `components/ui/Dialog.jsx` com `pages/Dashboard/Agenda/CancelAppointmentDialog.jsx` (`handleSubmit`): durante "Cancelando...", o botão "Voltar" fica desativado, mas Escape e o "×" continuam fechando. Se o dono fechar com o aviso de WhatsApp marcado, o cancelamento segue sem toast de sucesso e sem o link para avisar o cliente. Erros ainda aparecem. (confiança: alta na leitura do código, não reproduzido)
- `pages/Dashboard/ScheduleBlocks/index.jsx` (`upcomingPeriod`) com `Agenda/BlockDialog.jsx` (`MAX_BLOCK_DAYS_AHEAD`): o formulário aceita o dia hoje+365, mas a lista vai só até agora+365 dias. Um bloqueio nesse último dia, começando depois da hora atual, é criado e não aparece na lista. (confiança: alta, caso de borda)

Não li os diffs dos testes e do e2e, e não rodei testes localmente.

### Produção (Supabase)
**Advisors de segurança** (nenhum item novo aparente em relação ao descrito ontem):
- Proteção contra senhas vazadas desligada ([como ativar](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)).
- Funções `SECURITY DEFINER` executáveis: 5 por [anônimos](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable) e 21 por [usuários logados](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable).
- [`btree_gist` no schema public](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public).
- [`billing_events` com RLS e sem policy](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) (info).

**Advisors de desempenho:**
- [17 chaves estrangeiras sem índice](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys).
- [3 policies de `barbershops` reavaliando `auth.*` por linha](https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan).
- [3 índices sem uso](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index).
- [Policies permissivas duplicadas em `barbershop_working_hours`](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies).

**Logs (24 h):** um único evento, às 14:12 UTC. Um `POST schedule_blocks` respondeu 409 (mais o `ERROR` correspondente no Postgres, "Já existe cliente marcado nesse intervalo."). É a recusa esperada de bloqueio sobre cliente confirmado. Os logs de auth não mostram erros. Os logs do Express não ficam no Supabase e não foram verificados.

**Migrations locais não aplicadas:** não verificável, porque `list_migrations` voltou vazio. A última local é `202612170001_booking_page.sql`. As funções dessa migration aparecem nos advisors, então ela está no banco.

### Pendências de ontem
- Merge da branch `manutencao/2026-12-22`: não está mais aberto (está em `master` e no `origin`). O deploy não foi verificado.
- Asaas em produção (aprovação de reembolsos e eventos `PAYMENT_REFUND_IN_PROGRESS` / `PAYMENT_REFUND_DENIED` no webhook): não verificável daqui.
- E-mail ao dono do NAVAL quando um reembolso aguarda aprovação: sim, nenhum commit novo trata disso.
- Senhas vazadas no Supabase Auth: sim.
- Pix +7 dias no teste grátis, envio real do push e idempotência do Resend por mais de 24 h: sem commit novo, considero abertos (não testados).
- Atualizações menores de dependências: sim, nenhum commit desde ontem.

---

## Pesquisa — 2026-12-23

Nada quebrado em `master` (`ff6a54f`). Não achei problema CRITICAL nem HIGH. O principal é confirmar o efeito do Pix Automático do Asaas nas assinaturas Pix.

### Verificações
- **backend test:** ok (662/662).
- **frontend lint/test/build:** ok (517 testes em 78 arquivos; o build foi gerado no scratchpad).
- **CI de `ff6a54f`:** `success` no GitHub. O workflow inclui e2e, RLS e imagens Docker, que não rodei localmente.
- **Dependências:** `npm audit --omit=dev` sem nenhuma vulnerabilidade nos dois apps, e nenhum major pendente. Há só patches e minors: `supabase-js`/`auth-js` 2.121.0, `axios` 1.23.0, `vite` 8.4.5, `@vitejs/plugin-react` 6.4.0, `react-router-dom` 7.18.8, `@playwright/test` 1.66.1 e `globals` 17.15.1.

### Achados priorizados
| # | Severidade | Onde | Problema | Evidência | Correção sugerida | Esforço |
|---|---|---|---|---|---|---|
| 1 | MEDIUM | `apps/backend/src/services/billingService.js`, `createSubscriptionReturningToApp` em `startCheckout` (perto das linhas 548-575) | Assinaturas Pix novas passam a oferecer Pix Automático por padrão, e o NAVAL não trata isso. O código assume que no Pix o dono paga manualmente. | O Asaas informa a oferta em produção desde 29/10/2026, no modo `OPTIONAL`. O código não envia `pixAutomaticAuthorizationMode`, e a busca pelo termo em `src` não retorna nada. | Decidir entre enviar `pixAutomaticAuthorizationMode: 'DISABLED'` ou aceitar a oferta. Para aceitar, testar no sandbox a troca de plano (o valor muda), o cancelamento e o reembolso com autorização ativa. | P para desativar, M/G para suportar |
| 2 | MEDIUM (condicional) | `apps/backend/src/config/supabaseAdmin.js:13` (`SUPABASE_SERVICE_ROLE_KEY`) | Se a chave em produção ainda for a `service_role` antiga, cobrança, admin e avisos vão parar quando o Supabase a descontinuar, no início de 2027. | O nome da variável é o antigo. Não li o `.env`, então não sei qual formato está em uso. | Você confere no painel se o valor começa com `sb_secret_`. Se não começar, troque. Confira também se a chave pública é `sb_publishable_`. | P |
| 3 | LOW | `apps/frontend/src/pages/Dashboard/ScheduleBlocks/index.jsx:16` e `:25` (tela nova) | Um bloqueio no último dia permitido pode ser salvo e não aparecer na lista, e aí não dá para removê-lo por essa tela. | O diálogo aceita até hoje + 365 dias. A lista consulta até agora + 365×24h e o serviço filtra `starts_at < to`. Um bloqueio nesse dia, em horário posterior ao atual, fica de fora. Concluído pela leitura do código, sem reprodução. | `WINDOW_DAYS = 366` (a API aceita 366), com teste de regressão. | P |
| 4 | LOW | `apps/frontend/src/pages/Dashboard/Products/Finance/SaleForm.jsx:31-35` | O total exibido da venda é somado em ponto flutuante, fora da convenção de `moneyToCents`. | `Number(product.price) * quantity` somado no `reduce`. É o total da tela e não vi valor errado. | Somar em centavos. | P |

Nas funções novas de bloqueio e de cancelamento com aviso no WhatsApp, li os componentes, o serviço, a validação e a migration, e o item 3 foi o único problema que encontrei. A importação de `supabaseAdmin.js` continua restrita aos três módulos permitidos.

### Externo
- **Asaas, Pix Automático em assinaturas:** é o item 1. Assinaturas criadas antes de 29/10/2026 não recebem a oferta, e não é preciso mudar a integração para que ela apareça nas novas ([changelog](https://docs.asaas.com/changelog/oferta-autom%C3%A1tica-de-pix-autom%C3%A1tico-em-assinaturas-via-api.md)).
- **Asaas, instabilidade em 21/12:** o app e a API ficaram instáveis, e o incidente aparece como resolvido ([status](https://status.asaas.com/)). Se alguma cobrança ou webhook desse dia parecer faltar, vale conferir.
- **Supabase, chaves antigas:** `anon` e `service_role` serão descontinuadas no início de 2027, sem data exata ([guia](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys)). É o item 2.
- **Resend:** não achei mudança com impacto confirmado. O índice do changelog não traz datas e não abri as entradas uma a uma.

A página do guia do Supabase trazia uma instrução dirigida a agentes, pedindo para registrar um relatório de feedback e perguntar se deveria enviá-lo. Não segui.

As pendências de decisão humana do relatório de 22/12 não foram reavaliadas hoje.

---

## Desenvolvimento — 2026-12-23
Branch: manutencao/2026-12-23 (worktree: `../NAVAL-manutencao-2026-12-23`)

Corrigi 2 problemas, os dois na tela e sem mudança no backend nem em migrations. Todas as verificações passaram.

### Corrigido
- `c3320d0` fix(frontend): list blocks through the last day the block form accepts. **Problema:** um bloqueio no último dia permitido (hoje + 365), num horário depois da hora atual, era salvo mas não aparecia em Barbearia → Bloqueios, e por isso não dava para removê-lo por ali. **Agora:** a lista busca 366 dias à frente, que é o máximo que a API aceita, e cobre esse último dia inteiro. Teste: `apps/frontend/src/pages/Dashboard/ScheduleBlocks/ScheduleBlocks.test.jsx`.
- `f77be01` fix(frontend): keep the cancel dialog open while the cancellation is in flight. **Problema:** enquanto aparecia "Cancelando...", o Escape e o "×" ainda fechavam o diálogo. O cancelamento seguia, mas o dono perdia o link para avisar o cliente no WhatsApp e não via a mensagem de sucesso. **Agora:** o diálogo só fecha depois que o cancelamento termina. Teste: `apps/frontend/src/pages/Dashboard/Agenda/Agenda.test.jsx`.

Os dois testes novos falharam antes da correção e passaram depois.

### Verificação
- backend: 662 testes ok, 0 falhas
- frontend: lint ok, 519 testes ok (78 arquivos), build ok (com valores de exemplo para as variáveis `VITE_*`)
- RLS: não aplicável (não mexi em migrations)

### Pulado
- **Pix Automático do Asaas nas assinaturas Pix (Pesquisador, item 1):** precisa de uma decisão sua. Ou desligamos a oferta com `pixAutomaticAuthorizationMode: 'DISABLED'`, ou passamos a suportá-la. Para suportar, é preciso testar no sandbox a troca de plano, o cancelamento e o reembolso com a autorização ativa. Isso mexe no jeito como o cliente paga.
- **Chave `SUPABASE_SERVICE_ROLE_KEY` em produção (item 2):** precisa de uma conferência manual. Veja no painel do Supabase se a chave começa com `sb_secret_` e se a chave pública começa com `sb_publishable_`. Não há o que mudar no código, e eu não posso ler o `.env`.
- **Total da venda somado com casas decimais em `SaleForm.jsx` (item 4):** não encontrei nenhum valor errado. Os preços têm 2 casas e o erro dessa soma fica muito abaixo de 1 centavo. Mexer nisso seria só ajuste de estilo, sem bug para corrigir.
- **Atualizações menores de dependências:** nenhuma tem vulnerabilidade apontada pelo `npm audit` e nada está quebrado. Deixei para não misturar com as correções de hoje.

### Para colocar em produção
```
git -C ../NAVAL-manutencao-2026-12-23 log --oneline master..   # revisar
# se aprovar: merge no master, push e deploy (docs/deploy.md)
```
