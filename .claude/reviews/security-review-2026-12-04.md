# Security review — 2026-12-04 (estático + testes locais)

Sem CRITICAL/HIGH confirmados.

## MEDIUM
1. Agendamento público burlável via PostgREST direto (anon)
   - supabase/migrations/202611230001_scheduling.sql:38 (grant insert on appointments to anon)
   - supabase/migrations/202611290004_billing_subscriptions.sql:187-210 (policy anon insert)
   - supabase/migrations/202612030002_public_booking_phone_limit.sql:33-35 (telefone inválido => sem limite)
   - Exploit: chave publicável do bundle + POST /rest/v1/appointments (Prefer: return=minimal) com customer_phone "abc":
     sem rate limit do Express, sem honeypot, sem DDD, sem limite de 3 por telefone, sem limite de horizonte. Script lota todos os horários da agenda por meses/anos.
   - Fix: revogar INSERT de anon em appointments e expor RPC SECURITY DEFINER (ou endurecer o trigger para role anon):
     telefone normalizado obrigatório (raise se null), starts_at <= now()+90 dias, teto de agendamentos públicos criados por barbearia por janela (ex. 20/10 min).

2. Sem horizonte máximo no agendamento público (API e banco)
   - apps/backend/src/services/schedulingService.js:149 (só checa passado); policy idem.
   - Exploit: com o telefone de um cliente real, 3 POSTs para 2029/2030 => cliente fica bloqueado (BOOKING_LIMIT_REACHED) e o dono dificilmente vê.
   - Fix: rejeitar startsAt > hoje+90 dias no validador e na policy/trigger (mesmo limite do get_public_busy_times).

## LOW
3. legal_acceptances: ip e user_agent graváveis pelo cliente (202612040004:25) — dono forja a própria prova de aceite via PostgREST. Fix: preencher ip/ua no servidor (RPC definer chamada só pelo backend ou trigger) e revogar essas colunas.
4. account_delete() executável direto por authenticated (202612040003:239) pula stopBillingForAccountDeletion => assinatura Asaas continua cobrando sem conta. Fix: checar no SQL que não há asaas_subscription_id/checkout ativo (raise) ou só permitir via backend.

## Observação (bug, não segurança)
- authCache guarda só {id} (authCache.js:47); em requisição com cache, startCheckout envia email: undefined ao Asaas (billingService.js:210).

## Verificado OK
service_role só em billingStore/adminStore/notificationStore; admin via app_metadata.role com getUser fresco; webhook Asaas com token comparado em tempo constante e 503 se não configurado; redirects /billing/return fixos; CORS sem '*' em prod; trust proxy só redes privadas + Caddy descarta XFF; erros genéricos (INTERNAL_ERROR); HTML de share e e-mails escapados; markdown legal sem innerHTML e hrefs com allowlist; nenhum dangerouslySetInnerHTML; CSP com hash do script inline, frame-ancestors none, object-src none (style-src 'unsafe-inline' é o único afrouxamento); RPCs definer com search_path='' e checagem de dono + billing_require_access; overload antigo get_public_busy_times(uuid,..) removido; segredos fora do git; .mcp.json sem segredo; npm audit --omit=dev: 0 vulnerabilidades (backend e frontend); supabase/run_rls_tests.sh: TODOS OS TESTES DE RLS PASSARAM.
