# Deploy de produção do NAVAL

Passo a passo para colocar o NAVAL no ar. Os passos marcados com **(humano)** são decisões ou acessos que só o dono do projeto faz: agentes de IA não aplicam migrations no Supabase remoto nem mexem em contas de pagamento.

Como o NAVAL roda em produção:

```
Navegador ──https──▶ proxy com TLS (Caddy/Traefik/PaaS) ──▶ nginx :8080 (container web)
                                                               ├── /        → SPA (React)
                                                               └── /api/... → API :3000 (container api, sem porta no host)
```

A API só é alcançada pelo prefixo `/api`. Por isso, em produção:

- Webhook do Asaas: `https://<domínio>/api/webhooks/asaas`
- `API_PUBLIC_URL`: `https://<domínio>/api`
- Retorno do Checkout: `https://<domínio>/api/billing/return` (montado sozinho a partir do `API_PUBLIC_URL`)

## 1. Hospedagem e domínio (humano)

1. Escolha onde rodar: uma VM com Docker (ex.: um VPS) com um proxy que termina o TLS (Caddy é o mais simples) apontando para `localhost:8080`, ou um PaaS que rode Docker Compose.
2. Defina o domínio, por exemplo `https://app.seudominio.com.br`, com HTTPS válido. O webhook do Asaas e o Checkout exigem https.

## 2. Banco de dados (Supabase de produção)

1. **(humano)** Rode `supabase/verify_migrations.sql` no SQL Editor (é somente leitura) e veja o que está `PENDENTE`.
2. **(humano)** Antes da `202611290004_billing_subscriptions.sql`: ela deixa **isenta para sempre** toda barbearia que já existir no momento em que for aplicada. Apague barbearias de teste antes (a conta de demonstração pode ficar, ela deve ser isenta).
3. Antes da `202611300001_subscription_enforcement.sql`, confira que nenhum agendamento passa dos novos limites (senão a migration falha e volta atrás):
   ```sql
   select count(*) from public.appointments
    where char_length(customer_name) > 100 or char_length(customer_phone) > 25;
   ```
   E que o slug é único (a migration `202611250005` cria o índice):
   ```sql
   select indexname from pg_indexes where tablename = 'barbershops' and indexname = 'barbershops_slug_key';
   ```
4. **(humano)** Aplique, em ordem, as migrations pendentes de `supabase/migrations/`. As últimas são:
   `202611290001` → `0002` → `0003` → `0004` → `0005` → `0006` → `0007` → `202611300001`.
5. Rode o `verify_migrations.sql` de novo: tudo deve aparecer `APLICADA`.
6. Localmente, antes de aplicar, a suíte `supabase/run_rls_tests.sh` deve terminar em `TODOS OS TESTES DE RLS PASSARAM`.

> Depois da `202611300001`, o banco recusa dados do painel a quem não tem assinatura (RLS e RPCs com o código `PT402`). Suba o backend desta versão junto: ele traduz `PT402` para `402 SUBSCRIPTION_REQUIRED`.

## 3. Supabase Auth (humano)

1. Em **Authentication → URL Configuration**: Site URL = `https://<domínio>` e Redirect URLs com `https://<domínio>/**` (o link de redefinição de senha volta para `/login`).
2. Configure um SMTP próprio: o SMTP padrão do Supabase envia poucos e-mails por hora.
3. Dê o papel de admin à sua conta (veja "Painel admin" no README).

## 4. Variáveis de ambiente

`apps/backend/.env` (nunca commitar):

| Variável | Produção |
|---|---|
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | do projeto de produção |
| `SUPABASE_SERVICE_ROLE_KEY` | chave secreta (`sb_secret_...`) |
| `ASAAS_API_KEY` | chave de **produção**, entre aspas simples: `'$aact_...'` |
| `ASAAS_BASE_URL` | `https://api.asaas.com/v3` (vazio = sandbox, e a API avisa na subida) |
| `ASAAS_WEBHOOK_TOKEN` | 32 a 255 caracteres, ex.: `openssl rand -hex 32` |
| `API_PUBLIC_URL` | `https://<domínio>/api` |

`apps/frontend/.env`: `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` (públicas; nada de segredo em `VITE_*`). O `VITE_API_URL` já é `/api` no build de produção.

No shell que sobe o Compose: `export NAVAL_PUBLIC_ORIGIN=https://<domínio>`. Ele vira o `CORS_ORIGIN` da API, que precisa ser **exatamente** a origem do navegador: sem isso toda gravação responde 403. A API não sobe em produção com `CORS_ORIGIN` vazio ou `*`.

Ao subir, a API escreve no log `[startup] cobrança incompleta: ...` se faltar alguma variável de cobrança. Sem elas, barbearias novas não conseguem assinar e ficam bloqueadas.

## 5. Subir

```bash
./naval prod
./naval status
curl -s https://<domínio>/api/health     # {"status":"ok"}
```

`./naval restart prod` recria os containers e relê os `.env`. Em um redeploy, a API termina as requisições em andamento antes de sair (SIGTERM).

## 6. Asaas de produção (humano)

1. Na conta de produção do Asaas: **Integrações → Webhooks → Adicionar**.
2. URL `https://<domínio>/api/webhooks/asaas`, o mesmo `ASAAS_WEBHOOK_TOKEN`, envio sequencial, fila de sincronização ativada, seu e-mail para alertas.
3. Eventos: `PAYMENT_CREATED`, `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE`.

## 7. Teste de ponta a ponta

1. Criar conta e barbearia → cai na tela de assinatura (status `pending`).
2. Assinar com Pix e com cartão → o webhook chega e o painel libera.
3. Página pública `/book/<slug>`: agendar um horário.
4. Cancelar o plano em Configurações → Assinatura e reativar com cartão (o retorno passa por `/api/billing/return`).
5. Abrir `/admin/barbershops` com a conta admin.

## O que já está protegido

- Limite de requisições por IP: agendamento público (10/min para criar, 120/min para consultar), webhook (120/min) e checkout (20/min). As respostas acima do limite são `429 RATE_LIMITED`.
- nginx: `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS, corpo de até 1 MB.
- Containers com usuário sem privilégios, sistema de arquivos só leitura e `no-new-privileges`. A API não fica exposta no host.

## Pendências conhecidas (depois do primeiro deploy)

- `Content-Security-Policy` no nginx: precisa liberar o script inline de tema em `apps/frontend/index.html` (mover para arquivo ou usar hash) e o domínio do Supabase em `connect-src`.
- O limite de requisições fica na memória de cada instância da API. Com mais de uma instância, use um limite no proxy (ex.: `limit_req` do nginx) ou um armazenamento compartilhado.
- CI: rodar também `supabase/run_rls_tests.sh` e o build das imagens Docker.
- Backups: confira os backups automáticos do plano do Supabase.
