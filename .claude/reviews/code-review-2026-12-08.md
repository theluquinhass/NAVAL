# Code Review — 2026-12-08

**Escopo**: tudo o que entrou depois da revisão completa de 2026-12-04 (corrigida em `1d79f27`):
`dd771c4` (teste grátis de 30 dias no cadastro), `679d2b1` (dias grátis no admin) e `923d548` (planos mensal/semestral/anual + troca de plano), com foco na interação entre eles.
**Decisão**: APROVADO com comentários (nenhum CRITICAL ou HIGH).

## Validação

| Check | Resultado |
|---|---|
| Backend `npm test` | 473 passando |
| Frontend lint + Vitest + build | ok, 368 passando |
| Playwright e2e | 18 passando |
| RLS (`run_rls_tests.sh`) | TODOS OS TESTES DE RLS PASSARAM |
| CI em `923d548` | Backend, Frontend, Banco (RLS), Imagens Docker: success |

## CRITICAL
Nenhum.

## HIGH
Nenhum.

## MEDIUM

1. **[CORRIGIDO] `POST /billing/plan` sem limite de requisições** — `apps/backend/src/app.js:88-90`
   Checkout, conta e reembolso têm `createRateLimit`; a troca de plano não. Cada chamada faz até 4 requisições ao Asaas (PUT, GET e, se falhar, PUT de volta). Um dono (ou script com o token dele) pode martelar a API do Asaas, cujo limite é por conta e afeta todas as barbearias.
   *Correção*: `app.use('/billing/plan', createRateLimit({ windowMs: MINUTE, max: 10 }))`.

2. **[CORRIGIDO] Troca de plano não envia confirmação por e-mail** — `apps/backend/src/services/billingService.js:377`
   A troca muda preço e periodicidade do contrato. Contratação e reativação mandam o resumo por e-mail (Decreto 7.962/2013, art. 4º); a troca só mostra um aviso na tela.
   *Correção*: depois de salvar, chamar `sendContractConfirmation` (ou um e-mail curto de "plano alterado") com o plano novo e a data da próxima cobrança.

3. **[CORRIGIDO] Fatura em aberto e conciliação leem só a 1ª página de cobranças** — `billingService.js:52` e `:193` (pré-existente)
   `listSubscriptionPayments` usa `/subscriptions/{id}/payments` sem filtro (página padrão de 10). Depois de muitos meses no plano mensal, a cobrança em aberto ou a paga sem webhook pode ficar fora da página. A sessão dos dias grátis já criou `listPayments({ subscription, status })` exatamente por isso.
   *Correção*: usar `listPayments` com `status: 'PENDING'`/`'OVERDUE'` (fatura) e `'CONFIRMED'`/`'RECEIVED'` (conciliação).

4. **[CORRIGIDO] Teste grátis, pendente e isenta aparecem como "Plano Mensal · R$ 35,00/mês"** — `apps/frontend/src/pages/Dashboard/Settings/BillingPanel.jsx:223`
   A coluna `plan` tem padrão `monthly`, então quem nunca escolheu plano (teste grátis, isenta) vê "Plano Mensal" no topo da aba Assinatura.
   *Correção*: mostrar o plano só para `active`, `past_due` e `canceled`; nos demais, "Plano NAVAL".

## LOW

5. **[CORRIGIDO] Teste do cadastro dura 31 dias; o do admin dura exatamente N** — `supabase/migrations/202612080001_signup_free_trial.sql:25` x `billingRules.adminFreeDaysPlan` (`days - 1`)
   O cadastro grava `hoje + 30` e `billing_has_access` inclui o último dia (31 dias de acesso); os dias grátis do admin usam `hoje + dias - 1`. É a favor do cliente, mas o texto dos Termos diz "30 dias corridos contados do dia do cadastro". Alinhar (nova migration com `+ 29`) ou ajustar o texto.

6. **Aviso de fim do teste pode repetir** — `apps/backend/src/services/trialReminder.js:41-42`
   O e-mail é enviado antes de `recordEvent`; se a gravação falhar, o aviso sai de novo a cada hora. Raro; aceitável, ou gravar um evento "em envio" antes.

7. **`value` no PUT de assinatura não está na documentação do Asaas** — `billingService.changePlan`
   Mitigado: a troca confere a assinatura no Asaas e desfaz se valor/ciclo não baterem. Falta o teste real (mensal → anual) em produção ou sandbox.

8. **Preços duplicados no frontend e no backend** — `apps/frontend/src/utils/billing.js` (`PLANS`) e `apps/backend/src/services/billingRules.js` (`PLANS`)
   Documentado no AGENTS.md. Num reajuste, é fácil mudar um lado só. Opção: expor a lista de planos pela API e o frontend usar essa lista.

9. **[CORRIGIDO] "Ativa" sem assinatura no Asaas (forçada pelo admin) mostra "Trocar plano" e recebe 409 genérico** — `BillingPanel.jsx` (`canChangePlan`) / `PLAN_CHANGE_NOT_ALLOWED`
   A mensagem "Só dá para trocar de plano com a assinatura ativa e em dia" confunde nesse caso. Poderia vir `hasAsaasSubscription` em `GET /billing` para esconder o botão.

## Pontos verificados sem problema
- Dias grátis + planos: adiar cobranças só muda datas (mantém `value`), e a liberação usa o valor pago (`monthsPaidBy`), então semestral/anual continuam corretos.
- Assinar durante o teste (Pix ou cartão) cobra só no fim do teste em qualquer plano; o Checkout recebe `SEMIANNUALLY`/`YEARLY`.
- Conciliação com troca para plano mais longo não libera meses a mais (detecção com 1 mês, liberação pelo valor).
- Reembolso de 7 dias devolve o valor integral do 1º pagamento em qualquer plano.
- RLS: dono só lê `plan`; não consegue alterar (teste novo). `service_role` continua restrito aos 3 módulos documentados.
- Sem segredos, `console.log` de depuração, `TODO` ou `dangerouslySetInnerHTML` no código novo.
