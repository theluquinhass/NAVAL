# Code review: 4fbbb39..HEAD (14 commits, 242 arquivos)

**Data**: 2026-12-04
**Escopo**: `git diff 4fbbb39..HEAD` (105d4cf até 849d859). O commit 73d48f6 (LGPD, PR #7) foi feito em outra sessão e está incluído.
**Decisão**: REQUEST CHANGES

## Findings

### CRITICAL
Nenhum.

### HIGH

**H1. Editar despesa manual quebra para todo dono depois da migration 202612040003** (commit 73d48f6)
- `supabase/migrations/202612040003_data_subject_rights.sql:123-132` e `:134-157`
- `erasing_barbershop()` é SECURITY INVOKER e tem `revoke all ... from public, anon, authenticated`. A nova `finance_protect_stock_expenses()` (também INVOKER, trigger BEFORE UPDATE em `expenses`) chama essa função em `if tg_op = 'DELETE' and public.erasing_barbershop(old.profile_id)`. O Postgres confere o EXECUTE quando inicializa a expressão (`ExecInitFunc`), antes de avaliar o `AND`, e confere com o papel de quem chamou (`authenticated`).
- Cenário: o dono edita uma despesa manual em Financeiro e o backend faz `PUT /finance/expenses/:id`, que vira um `update public.expenses` com o JWT do usuário (`financeService.js:216`). O trigger dispara e o banco responde `permission denied for function erasing_barbershop` (42501), o que chega ao usuário como erro 500. A exclusão de produto não é afetada porque `products_delete_product` é SECURITY DEFINER. A suíte `rls_tests.sql` não pegou o problema porque só testa update de despesa de **outro** tenant, que o RLS filtra antes do trigger.
- Correção: nova migration (não editar a 0003) que faça `grant execute on function public.erasing_barbershop(uuid) to authenticated`, já que a função só lê um GUC transaction-local, ou que a deixe SECURITY DEFINER com grant. Também adicionar ao `rls_tests.sql` um caso positivo de update de despesa manual própria como `authenticated`.

### MEDIUM

**M1. O filtro `unpaid` pagina antes de filtrar e esconde os agendamentos mais recentes** (commit 18c965d)
- `apps/backend/src/services/schedulingService.js:247-252`
- `.range(0, 499)` (DEFAULT_PAGE_LIMIT 500) é aplicado no SQL com `order('starts_at')` ascendente, e `unpaidAppointments()` só filtra depois, em JS. O `count` passa a ser `rows.length`.
- Cenário: num período com mais de 500 agendamentos confirmados (por exemplo, um filtro de vários meses em Financeiro), os pendentes posteriores ao 500º, que são justamente os mais novos, não aparecem em "Registrar pagamento", e nada indica que a lista foi truncada.
- Correção: filtrar no banco (view ou RPC com `not exists` de pagamento líquido) ou ordenar de forma decrescente e paginar sobre o resultado filtrado.

**M2. Um reembolso que falhou pode deixar de ser reembolsável depois do 7º dia, apesar da mensagem "devolução garantida"** (commit 73d48f6)
- `apps/backend/src/services/billingService.js:295-312`, `billingRules.js:214`, `billingController.js:12`
- Quando `refundPayment` falha, o plano já foi cancelado e nada registra que o dono pediu a desistência. Na nova tentativa, `firstPaymentRefund` recalcula o prazo com `today > until`.
- Cenário: o dono pede o reembolso no 7º dia, o Asaas recusa o estorno Pix por saldo insuficiente e a API responde 502 ("a devolução está garantida"). No dia seguinte a nova tentativa recebe 409 NOT_REFUNDABLE ("o prazo de 7 dias terminou"). O dono exerceu o direito dentro do prazo e fica sem estorno automático.
- Correção: antes de chamar o Asaas, gravar o pedido (por exemplo um `billing_events` `NAVAL_REFUND_REQUESTED` com o `paymentId`) e, na nova tentativa, aceitar esse `paymentId` mesmo fora da janela.

### LOW

**L1. O e-mail de contrato roda de forma síncrona no webhook, antes de `recordEvent`**
- `apps/backend/src/services/billingService.js:399-408` (e `:250`, `:373`)
- `sendContractConfirmation` faz uma chamada ao Asaas (`getCustomer`) e outra ao Resend, com timeout de 10 s, antes do `recordEvent(event)`. Se o webhook demorar e o Asaas reenviar o evento, ele é reaplicado e o e-mail sai duas vezes.
- Correção: gravar o evento antes de enviar o e-mail ou disparar o e-mail sem `await` (`void`), como em `bookingNotifier`.

**L2. A porta de origem no access log pode ser forjada quando o nginx fica exposto direto**
- `apps/frontend/nginx.conf:6-9`
- O `map` repassa o `X-Client-Port` enviado pelo cliente. A API confia nele porque o peer (nginx) está numa rede privada. Isso só fica correto atrás do Caddy com `header_up` (documentado em `docs/deploy.md:82`). Com `NAVAL_HTTP_PORT` publicado sem `127.0.0.1`, o registro do Marco Civil aceita uma porta falsa.
- Correção: no nginx, usar sempre `$remote_port`, a menos que a requisição venha de um proxy confiável (`set_real_ip_from` com `real_ip_header`), ou documentar isso como limitação.

## Verificações feitas sem achado
- O service_role só é importado por `billingStore.js`, `adminStore.js` e `notificationStore.js`, como diz o AGENTS.md. `notificationStore` só faz leitura.
- `sharePage.js`, `bookingEmail.js` e `contractEmail.js` escapam o HTML. `LegalMarkdown` renderiza sem `innerHTML` e só aceita hrefs seguros.
- `legal_acceptances`: grant de INSERT por coluna (`accepted_at` não pode ser forjado), RLS por `auth.uid()` e tabela append-only.
- O CSV exportado neutraliza fórmulas. A exclusão de conta é confirmada no backend e para a cobrança no Asaas antes de apagar.
- Os redirecionamentos `/billing/return*` têm destino fixo (não há open redirect). O honeypot e o limite por telefone (PT429) estão corretos.

## Validação

| Check | Resultado |
|---|---|
| Backend `npm test` | Passa (410/410) |
| Frontend `npm run lint` | Passa |
| Frontend `npm run test` | Passa (287/287, 50 arquivos) |
| Frontend `npm run build` | Passa (aviso: chunk `index` com 710 kB) |
| RLS (`run_rls_tests.sh`) | Não rodado (fora do escopo autorizado); não cobre H1 |
