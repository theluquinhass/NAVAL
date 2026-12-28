# AGENTS.md — Guia para agentes de IA no NAVAL

Este arquivo orienta agentes de código (Claude Code, Codex, Cursor etc.) que trabalham neste repositório. Ele descreve as convenções **reais** do código; em caso de dúvida, o código vence este arquivo. Detalhes de produto e setup: [README.md](README.md). Docker: [docs/docker.md](docs/docker.md).

## 1. Visão geral

NAVAL é um SaaS multi-tenant para barbearias (agenda, agendamento público, clientes, serviços, horários, financeiro, produtos/estoque/vendas). É um monorepo **sem `package.json` na raiz**: `apps/backend/` (API Express) e `apps/frontend/` (SPA React) são projetos npm independentes. Toda a interface, mensagens de erro e documentação estão em **português (pt-BR)**.

```
Navegador ──/api──▶ Vite dev (:5173) ou nginx (:8080, prod) ──▶ Express (:3000) ──▶ Supabase (Postgres + RLS)
    └──────────────── Supabase Auth (login/sessão direto do navegador) ─────────────────┘
```

- O navegador autentica direto no Supabase Auth (`apps/frontend/src/lib/supabase.js`) e envia o JWT ao backend.
- O backend valida o token (`middlewares/authMiddleware.js`) e cria **um cliente Supabase por requisição com o JWT do usuário** (`createUserClient` em `src/config/supabase.js`), de modo que o RLS do Postgres isola os tenants. Rotas públicas usam `createPublicClient` (papel `anon`).

## 2. Mapa do repositório

| Caminho | Conteúdo |
|---|---|
| `apps/backend/src/app.js` | Montagem do Express: CORS, `GET /health` (público), routers, 404 e handler de erros |
| `apps/backend/src/server.js` | Sobe o servidor (`PORT`, padrão 3000) |
| `apps/backend/src/routes/` | Definição de rotas (`publicBookingRoutes.js` é a única sem auth) |
| `apps/backend/src/controllers/` | Valida entrada, chama serviços e traduz erros para HTTP |
| `apps/backend/src/services/` | Acesso ao Supabase e regras de negócio (`money.js`, `workingHoursRules.js`) |
| `apps/backend/src/validation/` | Validação de payloads; utilitários em `shared.js` (`isUuid`, `validateMoney`, datas ISO estritas) |
| `apps/backend/src/middlewares/` | `authMiddleware`, `authCache`, `requireSellsProducts`, `timing` (Server-Timing) |
| `apps/backend/test/*.test.js` | Testes `node:test` |
| `supabase/migrations/` | Migrations SQL versionadas (`AAAAMMDDNNNN_nome.sql`) |
| `supabase/run_rls_tests.sh` | Suíte de RLS em Postgres descartável via Docker (nunca toca no remoto) |
| `supabase/verify_migrations.sql` | Conferência **somente leitura** do schema aplicado |
| `apps/frontend/src/services/` | `api.js` (axios + interceptors) e um módulo `*Api.js` por domínio |
| `apps/frontend/src/pages/` | Páginas; `Dashboard/<Feature>/index.jsx` + componentes irmãos (ex.: `Finance/PaymentForm.jsx`, `Agenda/AppointmentDialog.jsx`, `WorkingHours/*`) |
| `apps/frontend/src/utils/dashboard.js` | Fuso, datas, dinheiro, `getErrorMessage`, `newIdempotencyKey` |
| `apps/frontend/src/hooks/` | `useAuth`, `useProfile`, `useLatestRequest` |
| `apps/frontend/src/routes/` | Guards de rota (`ProtectedRoute`, `GuestRoute`, `SetupRoute`, `ProfileRoute`, `ProductsRoute`) |
| `apps/frontend/src/styles/` | CSS próprio (`tokens.css`, `global.css`); cada página tem seu `.css` |
| `naval`, `compose.yaml`, `compose.prod.yaml` | Script e Compose de dev/produção local |
| `.github/workflows/ci.yml` | CI (Node 22) |

## 3. Setup e execução

Arquivos de ambiente: copie `apps/backend/.env.example` → `apps/backend/.env` e `apps/frontend/.env.example` → `apps/frontend/.env` e preencha `SUPABASE_URL`/`SUPABASE_PUBLISHABLE_KEY` e `VITE_SUPABASE_URL`/`VITE_SUPABASE_PUBLISHABLE_KEY` (chave publicável/anon). **Nunca leia, imprima ou commite os `.env` reais.**

**Com Docker** (script `./naval`, detalhes em `docs/docker.md`):

| Comando | O que faz |
|---|---|
| `./naval setup` | Cria os `.env` a partir dos exemplos e aponta o que falta |
| `./naval dev [-d]` | Dev com hot reload: app :5173 (Vite, proxy via `API_PROXY_TARGET`), API :3000 (nodemon) |
| `./naval prod` | Build de produção local: nginx :8080 servindo o SPA e fazendo proxy de `/api` |
| `./naval stop [dev\|prod\|all]`, `restart`, `logs`, `status`, `shell [api\|web]` | Operação dos containers |
| `./naval test [all\|backend\|frontend\|rls]` | Testes dentro dos containers |
| `./naval rls` | Suíte de RLS em Postgres descartável |
| `./naval clean` | Remove containers, volumes e imagens locais (pede confirmação) |

**Sem Docker** (Node ≥ 22):

```bash
cd apps/backend && npm install && npm run dev    # API em http://localhost:3000
cd apps/frontend && npm install && npm run dev   # App em http://localhost:5173 (/api → :3000)
```

## 4. Checklist de verificação antes de concluir

Rode o que corresponde ao que você mudou (são os mesmos comandos do CI):

```bash
cd apps/backend && npm test                                       # node --experimental-test-module-mocks --test
cd apps/frontend && npm run lint && npm run test && npm run build # ESLint, Vitest, build Vite
cd apps/frontend && npm run test:e2e                              # Playwright (e2e/, API mockada via page.route, Chrome instalado)
supabase/run_rls_tests.sh                            # ao mexer em migrations, policies, RPCs ou triggers (requer Docker)
```

- Resultado esperado do RLS: `TODOS OS TESTES DE RLS PASSARAM`.
- O build do frontend no CI usa valores *placeholder* para `VITE_*`; não dependa de Supabase real em testes.
- Não deixe `console.log` de depuração, testes `.only` ou arquivos temporários.

## 5. Convenções de código

**Gerais**
- JavaScript puro com **ESM** (`"type": "module"`); **não há TypeScript**. As regras genéricas em `.claude/rules/ecc/typescript/` que falam de tipos, `interface`, `zod` etc. não se aplicam; use JSDoc pontual quando ajudar.
- Código em `src/`: **4 espaços**, aspas simples, **sem ponto e vírgula**. Arquivos de configuração do frontend (`vite.config.js`, `eslint.config.js`) usam 2 espaços — siga o estilo do arquivo que estiver editando.
- Imports relativos com extensão `.js`/`.jsx` (predominante; alguns imports antigos omitem). Nomes: `camelCase` para funções/variáveis, `PascalCase` para componentes, `UPPER_SNAKE_CASE` para constantes e códigos de erro.
- Textos para o usuário em português; comentários de código podem ser em inglês ou português.
- Prefira imutabilidade e funções pequenas; não faça refatorações não pedidas.

**Backend**
- Camadas: `routes` → `controllers` → `validation` + `services`. Rotas só mapeiam caminho → controller.
- Validadores retornam `{ error: 'mensagem pt-BR' }` na falha e, no sucesso, o valor normalizado (o formato varia: `{ payload }`, `{ key }`, `{ date }`, `{ period }`); confira `error` antes de usar. O controller responde `400` com `{ error, code: 'VALIDATION_ERROR' }`. IDs de rota são checados com `isUuid` (`400 INVALID_ID`).
- Serviços lançam `Error('CODIGO')` (ex.: `BARBERSHOP_NOT_FOUND`); o controller traduz em um `handle*Error` para status + `{ error: 'mensagem pt-BR', code: 'CODIGO' }`. Respostas de sucesso embrulham o recurso: `{ service }`, `{ services }`, `{ profile }`; `204` em deleções.
- Serviços recebem `req.accessToken` e `req.user.id` e usam `createUserClient(token)`. Nunca use o cliente global `supabase` para ler/escrever dados de tenant (ele só serve para `auth.getUser`).
- Dinheiro: entra como string/número com até 2 casas (`validateMoney`), cálculos em centavos (`toCents`/`fromCents`/`sumCents` em `services/money.js`).
- Novas rotas autenticadas: registre em `app.js` com `authMiddleware` antes do handler 404. Rotas do painel também passam por `requireSubscription` (402 `SUBSCRIPTION_REQUIRED` sem assinatura); `/profile` e `/billing*` ficam fora para o dono bloqueado conseguir pagar. O banco aplica a mesma regra (migration `202611300001`): RPCs sem assinatura lançam SQLSTATE `PT402`, que os controllers traduzem com `isSubscriptionRequiredError`/`respondSubscriptionRequired` de `middlewares/requireSubscription.js`. O `/admin` é montado antes dos routers com assinatura. Planos (`billingRules.PLANS`, migration `202612080001`): mensal R$ 35, semestral R$ 175 e anual R$ 315; `billing_subscriptions.plan` guarda o plano, cada pagamento estende o acesso pelos meses do valor pago (`monthsPaidBy`) e `POST /billing/plan` troca o plano no Asaas a partir da próxima cobrança (com cobrança já gerada, a seguinte passa para o ciclo novo; qualquer falha desfaz no Asaas). Os preços do frontend (`utils/billing.js`) precisam ser iguais aos do backend. Checkout de cartão: `asaas_checkout_created_at` (migration `202612130001`) faz o checkout abandonado expirar depois de 60 min; antes de abrir outro checkout, assinar no Pix, cancelar, desistir ou excluir a conta, um checkout que o Asaas diz já fechado é procurado pela assinatura que criou (`closeCheckout`) para ligá-la ou pará-la, nunca deixando duas cobrando. Mensagens de erro de cobrança no frontend vêm do servidor (`billingErrorMessage`).
- Rotas públicas e de pagamento têm limite de requisições por IP (`middlewares/rateLimit.js`, montado em `app.js`; 429 `RATE_LIMITED`).
- Agendamento público: exige DDD, tem honeypot (`website`, 400 `BOOKING_REJECTED`) e no máximo 3 agendamentos futuros por telefone e barbearia (trigger da migration `202612030002`, SQLSTATE `PT429` → 429 `BOOKING_LIMIT_REACHED`). URLs desconhecidas respondem 404 antes da autenticação (`middlewares/knownRoutes.js`).
- Bloqueios de horário (`schedule_blocks`, migration `202612140001`, rotas `/schedule-blocks`): nenhum agendamento confirmado cai dentro de um bloqueio e nenhum bloqueio cobre cliente confirmado (SQLSTATE `PT409`, com trava por barbearia). No agendamento público o PT409 vira `SLOT_TAKEN` (o cliente não sabe do bloqueio); no painel, `SLOT_BLOCKED`; ao criar o bloqueio, `BLOCK_CONFLICT`. `get_public_busy_times` devolve os bloqueios como horário ocupado. A regra só vale para horários que ainda não começaram (migration `202612140002`): dá para fechar o resto do dia depois de atender e desfazer falta sob um bloqueio. Movimentações de estoque guardam `occurred_at` (data da venda/devolução, senão a do cadastro), preenchida por trigger, e a lista pagina por ela.

**Frontend**
- React 19 com componentes de função e hooks; react-router-dom 7; CSS próprio por página (sem Tailwind, sem biblioteca de UI).
- Chamadas HTTP só via `services/*Api.js` usando a instância `api` (o interceptor injeta o token; `skipAuth` para rotas públicas; 401 com token faz `signOut` local).
- Mensagens de erro: `getErrorMessage(error, 'fallback em pt-BR', { status: 'mensagem' })` de `utils/dashboard.js`.
- Recarregamentos assíncronos: use `useLatestRequest()` (`const isCurrent = beginRequest()`; só atualize estado se `isCurrent()`), como em `Customers`, `Services` e `Products`.
- Fuso de negócio **`America/Fortaleza`**: use `TIME_ZONE`, `fortalezaToday`, `fortalezaInputValue`, `toFortalezaIso`, `periodBounds` em vez de `new Date()` local.
- Dinheiro no cliente: mantenha valores como string no formulário e compare/some com `moneyToCents`; exiba com `formatMoney` (BRL).
- Chaves de idempotência (vendas, movimentações de estoque, pagamentos, estornos e despesas novas): gere uma vez para que **retentativas reenviem a mesma chave** (ver `Products/Finance/SaleForm.jsx`). Nos formulários do Financeiro e de Movimentações use `useIdempotencyKey(campos)` (`hooks/useIdempotencyKey.js`): mudar valor/vínculo depois de um envio gera chave nova, e o backend responde 409 `IDEMPOTENCY_KEY_REUSED` se a mesma chave chegar com outros dados. Listas longas (Financeiro, Movimentações) mostram a primeira página e `components/ui/LoadMore.jsx` busca o resto pelo `X-Total-Count`.
- Páginas grandes devem ser divididas em componentes irmãos na pasta da feature.
- Cada página é um arquivo separado no build (`routes/lazyPages.js`): o CSS dela só existe depois que ela carrega. Classe usada pelas rotas ou por várias páginas fica em `styles/global.css`/`ui.css` ou em `DashboardLayout.css` (painel), nunca no CSS de outra página. O navegador usa só o Supabase Auth (`@supabase/auth-js` em `lib/supabase.js`); não adicione `supabase-js` ao frontend.
- Acessibilidade: o lint inclui `eslint-plugin-jsx-a11y` (instalado com `overrides` no `package.json`, pois o peer range dele vai só até ESLint 9 — não remova o override). Labels associadas, botões com texto, sem `div` clicável.

## 6. Convenções de testes

- **Backend**: `apps/backend/test/<nome>.test.js`, `node:test` + `node:assert/strict`. Mocke dependências com `mock.module('../src/...', { namedExports: {...} })` **antes** de importar o módulo testado via `await import(...)`, e `after(() => mock.restoreAll())`. Controllers são testados com objetos `req`/`res` falsos.
- **Frontend**: testes ao lado do código (`*.test.js`/`*.test.jsx`), Vitest + jsdom (`globals: true`). Padrão: `vi.mock('../../../services/xApi.js', () => ({ fn: vi.fn() }))` seguido de `await import(...)` do mock e do componente. Use `@testing-library/react` (`render`, `screen`, `fireEvent`, `act`) — alguns testes antigos usam `createRoot` direto.
- **Datas**: testes não podem depender do fuso da máquina. Use instantes UTC absolutos (`'2026-11-25T13:00:00.000Z'`) e funções de Fortaleza. Para datas que passam por validação de período (`MAX_PAST_YEARS`, `MAX_FUTURE_DAYS`), gere-as **relativas a agora** em vez de datas fixas no passado, ou use `vi.useFakeTimers()`/`vi.setSystemTime`.
- Teste comportamento observável (status, corpo `{ error, code }`, texto na tela), inclusive caminhos de erro e respostas fora de ordem.
- Bug corrigido = teste de regressão junto.

## 7. Segurança e dados

- **Multi-tenant via RLS**: isolamento por `barbershop_id` + policies. Toda tabela nova precisa de RLS habilitado, policies por tenant e casos na suíte `rls_tests.sql`.
- **Nunca** use `service_role` nem chaves administrativas, nem as adicione ao código ou `.env.example`.
  - **Exceções documentadas (decisão do dono do projeto):** `SUPABASE_SERVICE_ROLE_KEY` é lida só por `apps/backend/src/config/supabaseAdmin.js` e esse cliente só pode ser importado pelos quatro módulos abaixo. Não importe `supabaseAdmin.js` em nenhum outro lugar nem o use para dados de tenant.
    1. `src/services/billingStore.js` — grava apenas `billing_subscriptions` e `billing_events` (webhook do Asaas, checkout, cancelamento e o registro do aviso de fim do teste grátis) e lista os testes grátis perto do fim.
    2. `src/services/adminStore.js` — lê `barbershops`, `billing_subscriptions` e `billing_events` para o painel admin; só grava overrides do admin em `billing_subscriptions` (status e dias grátis, `ADMIN_FREE_DAYS_<n>`) e o evento de auditoria em `billing_events` (com `barbershop_id`); nunca grava dados de tenant, com uma exceção: apagar uma foto imprópria da página de agendamento (`removeBookingImage`, auditoria `ADMIN_REMOVED_BOOKING_<COVER|LOGO>`), sem permissão para ler o conteúdo dela. Para assinante ativo, os dias grátis também adiam no Asaas a cobrança já gerada e a próxima (`postponeSubscriptionCharges` em `billingService.js`, orquestrado por `services/adminFreeDays.js`). "Marcar ativa" em barbearia pendente ou inadimplente perdoa o que já venceu: apaga no Asaas as cobranças vencidas (não a que vence hoje) e libera o acesso até a próxima cobrança real, sem nunca encurtar um período em curso (`forgiveDueCharges`, orquestrado por `services/adminStatusChange.js`); numa pendente, o contrato começa ali e o e-mail de confirmação sai na hora (`sendForgivenContractConfirmation`), porque o webhook só manda na passagem para ativa. "Cancelar assinatura" e "Marcar isenta" param a assinatura no Asaas (`stopRemoteSubscription`), como o cancelamento feito pelo dono. As duas ações usam a mesma trava por barbearia (`services/adminLocks.js`).
    3. `src/services/notificationStore.js` — lê o e-mail do dono, o nome da barbearia, `notify_booking_email` e os aparelhos com push (`push_subscriptions`) para o aviso de agendamento novo (o agendamento público roda como `anon`) e para o aviso de fim do teste grátis (`services/trialReminder.js`, roda sem usuário). A única gravação é apagar aparelhos que o serviço de push informou como desativados (404/410).
    4. `src/services/referralStore.js` — links de indicação do painel admin: só grava `referral_links` (criar, ativar/desativar) e lê os totais.
  - Segredos do Asaas (`ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`) e do Resend (`RESEND_API_KEY`) ficam só no `.env` do backend.
- Teste grátis: toda barbearia nova nasce em `trial` por 30 dias (trigger da migration `202612080001`), sem cartão. O servidor roda `sendTrialEndingReminders` de hora em hora e manda um e-mail ao dono uma vez por teste, nos 3 últimos dias (registro em `billing_events`, id `naval-trial-ending:<barbearia>:<último dia>`).
- Notificação no celular (Web Push): o dono ativa por aparelho em Configurações → Notificações (`utils/push.js`, `public/sw.js`, que só guarda a página `offline.html`; nunca faça cache do app nem da API). Os aparelhos ficam em `push_subscriptions` (migration `202612110001`, gravação só por `push_subscribe`/`push_unsubscribe`). O servidor só envia para hosts dos serviços de push (Google, Mozilla, Apple, Microsoft; `isAllowedPushEndpoint` em `config/push.js` e check no banco), para evitar SSRF. A mensagem não leva o nome do cliente. Chaves VAPID só no `.env` do backend.
- Personalização da página de agendamento (menu Barbearia → Personalização, `/dashboard/personalization`, migration `202612170001`): cor (lista fixa) e mensagem em `booking_page_settings`; capa (1200x630, também prévia do link) e logo (512x512) em `booking_page_images`, JPEG de até 300 KB no próprio Postgres. O navegador recorta e regrava a foto (`utils/photo.js`) e a API confere o tamanho e tira EXIF/GPS (`services/jpeg.js`). O público só lê pelas RPCs `get_public_booking_page`/`get_public_booking_image`, que não devolvem nada sem assinatura; qualquer falha volta para a página e a imagem padrão do NAVAL. Cores e limites precisam ser iguais em `bookingPageValidation.js`, `utils/bookingPage.js`, `accents.css` e no banco. O CSP bloqueia `blob:`: use canvas para prévias locais. A foto pública é conferida de novo na saída (o dono pode gravar direto no banco com o próprio token), fica 5 min em memória (`bookingImageCache.js`, limpa nas remoções) e tem limite de requisições separado dos horários. O `robots.txt` precisa liberar `/api/booking/`, senão Facebook e Telegram não buscam a foto da prévia.
- Links de indicação (`/admin/referrals`, migration `202612280002`): só o admin cria; links são desativados, nunca apagados. O código (`?ref=`) fica na memória e na URL durante a visita (`utils/referral.js`), **nunca** em cookie ou `localStorage` (a Política de Privacidade promete pedir a escolha antes), e vai no `signUp` como `referral_code`; o trigger `referral_register_signup` atribui a barbearia ao link e nunca impede o cadastro. O webhook guarda o valor de cada cobrança uma vez (`referral_record_payment`) e estornos saem do total (`referral_reverse_payment`), sem nunca derrubar a cobrança. Excluir a conta deixa só o mês e o valor total. As tabelas não têm acesso para `anon`/`authenticated`.
- App instalável (PWA), só para o dono: `utils/installApp.js` captura a instalação do Chrome (iniciado em `main.jsx`), `components/install/AppPrompts.jsx` mostra um convite por vez (instalar; depois notificações, com um toque) e o menu tem "Instalar o app". Em `/book/:slug` o manifest é removido, para o cliente não instalar o painel do dono. Ao mudar `offline.html`, aumente o número de `OFFLINE_CACHE` em `sw.js`.
- Avisos de agendamento novo: `appointments.source` (`public`/`owner`, definido por trigger da migration `202612040001`), painel consulta `GET /notifications/bookings?since=` a cada 30 s (`hooks/useBookingNotifications.js`) e o backend envia e-mail em segundo plano (`services/bookingNotifier.js`), sem nunca atrasar ou derrubar o agendamento.
- **Nunca** aplique migrations em um projeto Supabase remoto (`supabase db push`, SQL Editor etc.). Crie a migration em `supabase/migrations/` com o próximo prefixo e valide localmente com `run_rls_tests.sh`; a aplicação remota é decisão humana. `verify_migrations.sql` é somente leitura.
- Migrations já existentes não devem ser editadas; corrija com uma nova migration.
- **Nunca** leia, imprima ou commite `apps/backend/.env` / `apps/frontend/.env` (o `.gitignore` já os exclui; só `.env.example` é versionado).
- Variáveis `VITE_*` são embutidas no bundle e **públicas**: só URL e chave publicável, jamais segredos.
- Autorização é garantida no backend (`authMiddleware` + RLS); guards de rota no frontend são só UX. Valide toda entrada no backend, mesmo que o frontend já valide.
- Não vaze detalhes internos em respostas de erro (o handler global responde `INTERNAL_ERROR`). `CORS_ORIGIN` é obrigatório em produção.

## 8. Git e fluxo de trabalho

- Commits no estilo **Conventional Commits, em inglês**, minúsculos e no imperativo: `feat: add product finance, stock expenses and setup opt-in`, `fix: restore ...`, `refactor: ...`; escopo opcional (`feat(frontend): ...`).
- Não faça commit, push, stash, checkout ou reset sem pedido explícito; o working tree pode conter trabalho não commitado de outras pessoas/agentes.
- Mudanças pequenas e focadas; atualize `README.md`/`docs/docker.md` quando alterar comandos, variáveis ou setup.

## 9. Regras do Claude Code e referências

- `.claude/rules/ecc/` contém regras genéricas (common, typescript, react, web) carregadas pelo Claude Code. Quando divergirem deste arquivo (ex.: TypeScript, Tailwind, ferramentas não usadas aqui), **siga este AGENTS.md e o código existente**.
- [README.md](README.md): funcionalidades, stack, estrutura, banco e arquitetura multi-tenant.
- [docs/docker.md](docs/docker.md): Docker, portas (`NAVAL_WEB_PORT`, `NAVAL_API_PORT`, `NAVAL_HTTP_PORT`, `NAVAL_PUBLIC_ORIGIN`) e problemas comuns.
