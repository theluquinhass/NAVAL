# Revisão — assinatura, checkout, pagamentos e Asaas (2026-12-08)

**Escopo**: `billingService.js`, `billingRules.js`, `billingStore.js`, `billingAccessService.js`, `asaasClient.js`, `contractEmail.js`, `adminFreeDays.js`, `billingController.js`, `billingValidation.js`, `config/billing.js`, regras do banco (`billing_has_access`, `billing_owner_status`), e no frontend `SubscribeForm`, `Subscribe/index.jsx`, `BillingPanel`, `PlanChangeDialog`. Conferido também contra os dados reais do Asaas e do banco (somente leitura).
**Decisão**: PEDIR MUDANÇAS (1 HIGH).
**Validação**: CI verde em `9c69150` (backend, frontend, RLS, Docker).

## HIGH

1. **Refazer o checkout pode apagar uma assinatura que acabou de ser paga (cobrança dupla)** — `billingService.js:323` (`startCheckout`)
   Dono com status `pending` (ou bloqueado) paga o Pix e, antes de o webhook chegar, clica em "Trocar forma de pagamento" e assina de novo. Como o status ainda é `pending`, o checkout apaga a assinatura antiga no Asaas (o pagamento feito não é devolvido) e cria outra, que cobra de novo hoje. A conciliação do status (a cada 5 s na tela) reduz a janela, mas não a fecha.
   *Correção*: antes de apagar a assinatura antiga, listar as cobranças dela; se houver uma paga ainda não aplicada (`missedPaymentEvent`), aplicá-la e responder `ALREADY_SUBSCRIBED` em vez de recriar.

## MEDIUM

2. **Estorno ou contestação feitos fora do NAVAL não cortam o acesso** — `billingRules.nextStateForEvent`
   O webhook só trata pagamento confirmado/recebido e atraso. `PAYMENT_REFUNDED`, `PAYMENT_CHARGEBACK_REQUESTED`/`PAYMENT_CHARGEBACK_DISPUTE` e `PAYMENT_DELETED` são ignorados: se você estornar pelo painel do Asaas ou o cliente contestar no cartão, o acesso continua até o fim do período pago.
   *Correção*: nesses eventos, voltar `current_period_end` para o vencimento daquela cobrança (sem encurtar outros períodos pagos) e marcar `past_due`.

3. **Dono em atraso (ainda na tolerância) não consegue trocar cartão por Pix** — `billingService.js:306`
   Com `past_due` e acesso, o checkout responde "Sua assinatura já está ativa". Se o cartão está recusando, ele precisa esperar ser bloqueado para mudar a forma de pagamento.
   *Correção*: permitir trocar a forma de pagamento da assinatura (`PUT /subscriptions/{id}` com `billingType` e `updatePendingPayments: true`) e mostrar o link da cobrança atualizada.

4. **O e-mail de contratação roda dentro do webhook** — `billingService.handleWebhookEvent`
   Antes de responder ao Asaas, o webhook espera até 3 chamadas ao Asaas (até 15 s cada) e o envio ao Resend. Com Asaas lento, o webhook demora; se o Asaas reenviar o mesmo evento nesse meio-tempo, o e-mail sai duas vezes.
   *Correção*: disparar o e-mail em segundo plano (como o aviso de agendamento novo), depois de gravar o evento.

## LOW

5. **Eventos da assinatura (não da cobrança) são ignorados** — `billingValidation.validateWebhookEvent`
   O id da assinatura só é lido de `payment.subscription`. `SUBSCRIPTION_DELETED`/`SUBSCRIPTION_INACTIVATED` (por exemplo, apagar a assinatura direto no painel do Asaas) não atualizam o NAVAL: a tela segue "Ativa, próxima cobrança em …".
6. **"Ativar" no admin com cobrança em aberto no Asaas dá um mês grátis** — `billingRules.adminStatusPatch`
   Caso real: Barbearia do Daniel foi ativada no admin em 04/12 com a cobrança de 04/12 sem pagar; ficou com acesso até 04/01 (+7 dias de tolerância). Se for intencional, ok; senão, o admin deveria avisar que há cobrança em aberto.
7. **Assinar com Pix durante o teste dá 7 dias a mais** — a linha vira `active` com o fim do teste como fim do período, e `active` tem 7 dias de tolerância. Decisão de produto; documentar ou usar `trial` até o 1º pagamento.
8. **Comentário fora do lugar** — `billingService.js:12-13` (o comentário do Pix ativo ficou em cima de `CARD_REACTIVATION_STATUSES`).
9. Pendentes da revisão anterior: aviso de fim do teste pode repetir; preços duplicados no frontend e no backend; troca de plano ainda sem teste real no Asaas.

## Conferido e correto
- Valor e ciclo por plano no checkout (Pix e cartão) e no Checkout do Asaas; liberação pelos meses do valor pago; troca de plano verificada e desfeita se o Asaas não aplicar.
- Webhook: token comparado em tempo constante, validação do corpo, idempotência por id de evento, 5xx para o Asaas tentar de novo, limite de 120/min.
- Corrida de dois checkouts ao mesmo tempo (compare-and-set em `replaceSubscriptionIfUnchanged`); assinatura órfã desfeita se o banco falhar.
- Reembolso de 7 dias: só o 1º pagamento do cliente, para a cobrança antes de estornar, pedido registrado antes (pode repetir depois do prazo se o Asaas falhar).
- Cancelamento apaga a assinatura no Asaas antes de marcar cancelada; exclusão de conta para a cobrança antes de apagar.
- Pix: chave ativa e conta aprovada no Asaas; QR Code gerado para as cobranças reais; e-mail do cliente agora vai para o Asaas (correção `9c69150`).
- Nada de dados de cartão no NAVAL; segredos só no `.env` do backend; `service_role` restrito aos 3 módulos documentados.
