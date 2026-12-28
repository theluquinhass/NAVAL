# 💈 NAVAL

**Gestão inteligente para barbearias.**

O NAVAL é uma plataforma SaaS para simplificar a gestão de barbearias, centralizando agendamentos, serviços, clientes, financeiro e estoque em um único lugar.

> 🚧 **Status:** Em desenvolvimento. Backend, frontend e testes automatizados já implementados; a aplicação depende de um projeto Supabase configurado e das migrations do repositório.

## 🎯 Objetivo do projeto

O NAVAL busca resolver problemas comuns na rotina de barbearias:

- Agendamentos controlados manualmente.
- Conflitos de horários.
- Dificuldade no gerenciamento de serviços e horários.
- Falta de organização dos clientes.
- Ausência de controle centralizado do financeiro e dos produtos.

O projeto tem foco inicial em barbearias de Parelhas/RN e região, buscando validar o produto com estabelecimentos reais antes de expandir.

## ✨ Funcionalidades

### Implementadas

#### Painel administrativo
- [x] Cadastro e autenticação de usuários (Supabase Auth).
- [x] Configuração inicial da barbearia (perfil, slug, nome do barbeiro e telefone).
- [x] Gerenciamento de serviços e preços.
- [x] Configuração de horários de funcionamento, com múltiplos períodos por dia.
- [x] Gerenciamento de agendamentos (criação e visualização da agenda).
- [x] Cadastro e histórico de clientes.
- [x] Indicadores básicos de faturamento (dashboard e financeiro: receitas, despesas, reembolsos e categorias).
- [x] Produtos, movimentações de estoque, vendas e respectivos indicadores (dependem das migrations 010–015; veja [Banco de dados](#-banco-de-dados)).

#### Agendamento online
- [x] Página pública por barbearia (`/book/:slug`).
- [x] Visualização de serviços e preços.
- [x] Consulta de horários disponíveis.
- [x] Agendamento online.
- [x] Status dos agendamentos (confirmado/cancelado).

#### Regras de negócio
- [x] Prevenção de agendamentos conflitantes.
- [x] Respeito à duração de cada serviço.
- [x] Controle de horários e períodos de funcionamento.
- [x] Isolamento de dados entre barbearias (`barbershop_id` + RLS).
- [x] Validação das operações no backend (`apps/backend/src/validation/`).
- [x] Testes automatizados de validações, serviços, rotas e regras de negócio.

#### Retorno de clientes e assinatura
- [x] Aviso de retorno: chamar pelo WhatsApp clientes que estão demorando para voltar ([spec](docs/specs/aviso-de-retorno.md)).
- [x] Lembrete no celular do cliente: a confirmação do agendamento público oferece "Adicionar ao calendário" (`.ics` com alarme 1h antes) e "Google Agenda"; na Agenda, o dono pode enviar a confirmação pelo WhatsApp com o link da agenda. Tudo é gerado no navegador (`src/utils/calendarEvent.js`), sem endpoint público. Limitação aceita: o evento salvo no celular não acompanha cancelamento ou remarcação.
- [x] App no celular (PWA): o dono instala o painel pelo navegador, no Android (botão "Instalar app") e no iPhone (passo a passo "Adicionar à Tela de Início"), e ativa as notificações de agendamento novo com um toque. Sem internet, o app mostra uma página própria; a agenda não funciona offline.
- [x] Personalização da página de agendamento (menu Barbearia → Personalização): foto de capa (também usada na prévia do link no WhatsApp), logo, cor e mensagem de boas-vindas.
- [x] Lembretes de amanhã no Início: lista os clientes do dia seguinte com um botão que abre o WhatsApp do barbeiro com o lembrete pronto (sem custo de API; marca no navegador quem já foi lembrado).
- [x] Bloqueio de horário em Barbearia → Bloqueios (almoço, folga, compromisso; a Agenda mostra os bloqueios do dia): a página pública não oferece o intervalo e o banco recusa agendamento dentro dele (`schedule_blocks`, migration `202612140001`).
- [x] Assinatura mensal pelo Asaas (cartão ou Pix), com bloqueio de quem não paga na API e no banco (RLS).
- [x] Painel admin para acompanhar as barbearias e ajustar o status da assinatura.
- [x] Links de indicação no painel admin, com cadastros e pagamentos de cada link.

### Ainda planejadas
- [ ] Agenda semanal com visualização de calendário.
- [ ] Seleção de múltiplos profissionais por unidade.
- [ ] Confirmação de agendamentos por e-mail/SMS.
- [ ] Deploy de produção e primeiros clientes ([guia de deploy](docs/deploy.md)).

## 🛠️ Tecnologias

### Frontend
- React 19 e Vite 8
- React Router 7
- Axios
- CSS próprio (tokens, variáveis e componentes; **sem Tailwind CSS**)
- ESLint 10 e Vitest 5 (com Testing Library e jsdom)

### Backend
- Node.js 22+ e Express 5
- API REST
- Autenticação via Supabase Auth
- Testes com `node:test`

### Banco de dados
- Supabase (PostgreSQL), Row Level Security (RLS) e migrations versionadas

### Infraestrutura
- Docker e Docker Compose (desenvolvimento e build de produção local, com nginx)
- Git e GitHub
- GitHub Actions para CI (Node 22)
- Supabase CLI para aplicar migrations

## 🏗️ Estrutura do projeto

```text
NAVAL/
├── apps/
│   ├── backend/                   # API REST (Express)
│   │   ├── src/
│   │   │   ├── config/            # cliente Supabase
│   │   │   ├── controllers/       # barbershop, scheduling, customers, finance, products, dashboard...
│   │   │   ├── middlewares/       # autenticação, cache e timing
│   │   │   ├── routes/            # rotas REST públicas e privadas
│   │   │   ├── services/          # regras de negócio e acesso ao Supabase
│   │   │   ├── validation/        # validações de payloads
│   │   │   ├── app.js
│   │   │   └── server.js
│   │   ├── test/                  # testes com node:test
│   │   ├── .env.example
│   │   ├── Dockerfile             # estágios dev (nodemon) e prod
│   │   ├── package.json
│   │   └── package-lock.json
│   └── frontend/                  # SPA (React + Vite)
│       ├── src/
│       │   ├── assets/            # artes e imagens do projeto
│       │   ├── components/        # componentes; layout/ tem DashboardLayout, Header e Sidebar
│       │   ├── contexts/          # autenticação, perfil e tema
│       │   ├── hooks/
│       │   ├── lib/               # cliente Supabase
│       │   ├── pages/             # Landing, Login, Register, Setup, Booking, Dashboard/*
│       │   ├── routes/            # rotas protegidas, de convidado e por perfil
│       │   ├── services/          # clientes HTTP da API
│       │   ├── styles/
│       │   ├── utils/
│       │   ├── App.jsx
│       │   └── main.jsx
│       ├── public/
│       ├── .env.example
│       ├── Dockerfile             # estágios dev (Vite), build e prod (nginx)
│       ├── eslint.config.js
│       ├── index.html
│       ├── nginx.conf             # SPA + proxy /api em produção
│       ├── package.json
│       ├── package-lock.json
│       └── vite.config.js         # plugin React, proxy /api e configuração do Vitest
├── docs/
│   └── docker.md                  # guia completo do Docker Compose e do ./naval
├── supabase/                      # banco de dados (Supabase CLI roda a partir da raiz)
│   ├── migrations/                # migrations SQL versionadas
│   ├── rls_local_shim.sql         # shim local de auth/roles para testar RLS
│   ├── rls_tests.sql              # suíte de RLS em transação descartável
│   ├── run_rls_tests.sh           # executa a suíte em PostgreSQL local (Docker)
│   └── verify_migrations.sql      # compara versões por impressão do schema (read-only)
├── .github/
│   └── workflows/
│       └── ci.yml                 # backend: testes; frontend: lint, testes, build e e2e
├── AGENTS.md                      # guia para agentes de IA
├── compose.yaml                   # Docker: ambiente de desenvolvimento (app :5173, API :3000)
├── compose.prod.yaml              # Docker: build de produção local (nginx :8080)
├── naval                          # comandos de inicialização (./naval help)
├── .gitignore
└── README.md
```

## 🚀 Começando

### Com Docker (caminho mais rápido)

Se você tem Docker e Docker Compose v2, não precisa instalar Node.js:

```bash
./naval setup   # cria apps/backend/.env e apps/frontend/.env a partir dos exemplos
# preencha os dois .env com a URL e a chave publicável do seu projeto Supabase
./naval dev     # app em http://localhost:5173 e API em http://localhost:3000, com hot reload
```

Outros comandos úteis: `./naval prod` (build de produção local em http://localhost:8080), `./naval test`, `./naval logs`, `./naval stop` e `./naval help`. O passo a passo completo, a arquitetura e a solução de problemas estão em **[docs/docker.md](docs/docker.md)**.

O banco continua sendo o projeto Supabase remoto, com as migrations aplicadas (veja [Banco de dados](#️-banco-de-dados)).

### Sem Docker

Instale o Node.js e rode a API e o app direto na sua máquina.

#### Pré-requisitos

- **Node.js 22 ou superior** (`node --version`) e npm.
- Um projeto no [Supabase](https://supabase.com/) com Auth habilitado.
- [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) instalada para aplicar as migrations.

#### 1. Instale as dependências

```bash
cd apps/backend
npm install

cd ../frontend
npm install
```

#### 2. Configure o ambiente

Copie os arquivos de exemplo e preencha com os valores do seu projeto:

```bash
cp apps/backend/.env.example apps/backend/.env
cp apps/frontend/.env.example apps/frontend/.env
```

| Arquivo | Variável | Descrição |
|---|---|---|
| `apps/backend/.env` | `PORT` | Porta do servidor Express (padrão: `3000`). |
| `apps/backend/.env` | `CORS_ORIGIN` | Origens do frontend permitidas pelo CORS (dev: `http://localhost:5173`; múltiplas separadas por vírgula; obrigatório em produção). |
| `apps/backend/.env` | `SUPABASE_URL` | Project URL do Supabase. |
| `apps/backend/.env` | `SUPABASE_PUBLISHABLE_KEY` | Chave publicável/anon do Supabase. |
| `apps/backend/.env` | `SUPABASE_SERVICE_ROLE_KEY` | Chave secreta do Supabase. Usada **só** pela cobrança e pelo painel admin (ver `AGENTS.md`). |
| `apps/backend/.env` | `ASAAS_API_KEY` | Chave da API do Asaas, entre aspas simples (começa com `$`). |
| `apps/backend/.env` | `ASAAS_BASE_URL` | `https://api-sandbox.asaas.com/v3` (padrão) ou `https://api.asaas.com/v3` em produção. |
| `apps/backend/.env` | `ASAAS_WEBHOOK_TOKEN` | Token do webhook do Asaas (32 a 255 caracteres). |
| `apps/backend/.env` | `API_PUBLIC_URL` | Endereço público https da API. Atrás do nginx de produção é `https://<domínio>/api`. |
| `apps/backend/.env` | `TRUST_PROXY` | Opcional. De quem aceitar `X-Forwarded-For` (padrão: redes privadas, como o nginx do Docker). |
| `apps/frontend/.env` | `VITE_API_URL` | Base URL da API REST. Em dev, `/api` usa o proxy do Vite; `http://localhost:3000` acessa o backend diretamente. |
| `apps/frontend/.env` | `VITE_SUPABASE_URL` | Project URL do Supabase (cliente do navegador). |
| `apps/frontend/.env` | `VITE_SUPABASE_PUBLISHABLE_KEY` | Chave publicável/anon do Supabase (cliente do navegador). |

Nunca commite os arquivos `.env`: apenas os `.env.example` versionados.

#### 3. Proxy de desenvolvimento `/api`

O `apps/frontend/vite.config.js` possui um proxy de `/api` para `http://localhost:3000` com `changeOrigin: true` e remoção do prefixo `/api`. Assim, uma chamada do frontend para `/api/services` chega ao backend como `/services`.

Com `VITE_API_URL=/api`, o navegador fala apenas com o Vite (sem problemas de CORS). Se usar `VITE_API_URL=http://localhost:3000`, as requisições vão direto ao backend e `CORS_ORIGIN` precisa corresponder à origem do frontend.

#### 4. Rode localmente

```bash
# Terminal 1 — API (http://localhost:3000)
cd apps/backend
npm run dev

# Terminal 2 — App (http://localhost:5173)
cd apps/frontend
npm run dev
```

## 🗄️ Banco de dados

As migrations ficam em `supabase/migrations/`. Para aplicá-las em um projeto remoto:

Rode a partir da **raiz** do repositório (onde fica a pasta `supabase/`):

```bash
supabase login
supabase link --project-ref SEU_PROJECT_REF
supabase db push
```

Para conferir o que já está aplicado, execute o arquivo somente leitura `supabase/verify_migrations.sql` no SQL Editor do Supabase (ou por um MCP de banco em modo somente leitura). Ele lista cada arquivo esperado e o status (`APLICADA`/`PENDENTE`) comparando colunas, constraints, funções, triggers, policies e índices. Não depende de `supabase_migrations.schema_migrations`, que não existe em todos os projetos; as consultas baseadas nessa tabela ficam comentadas no fim do arquivo para quem as tiver.

> ⚠️ **Atenção:** todas as migrations de `supabase/migrations/` precisam estar aplicadas, em ordem, para o backend funcionar, inclusive as de produtos/financeiro (`202611250010` a `202611250015`), as de aviso de retorno (`202611290001`/`0002`), as de assinatura (`202611290004` a `0007`) e a que bloqueia no banco quem não tem assinatura (`202611300001`). Rode `supabase/verify_migrations.sql` antes e depois de aplicar: ele aponta o que está `PENDENTE`. O passo a passo de produção está em [docs/deploy.md](docs/deploy.md).

### Testes de RLS (local, sem tocar no remoto)

A suíte `supabase/rls_tests.sql` valida leitura, inserção, atualização e exclusão entre dois tenants fabricados, além das RPCs `security definer` e do acesso `anon`. Ela roda em um container PostgreSQL descartável com todas as migrations aplicadas e termina em `ROLLBACK`, sem gravar dados.

```bash
supabase/run_rls_tests.sh
```

O script usa Docker, cria o container `naval-rls-test-<pid>`, aplica o shim `auth.uid()` e remove o container ao final. Resultado esperado: `TODOS OS TESTES DE RLS PASSARAM` (72 verificações).

> ℹ️ Dois comportamentos são intencionais e estão cobertos pela suíte: horários de funcionamento são públicos para `anon` **e** `authenticated`; e um estorno cross-tenant é barrado primeiro pelo `BEFORE trigger`, que consulta `payments` sob RLS e não vê o pagamento do outro tenant.

## ✅ Testes e CI

Com Docker, `./naval test` roda tudo isso dentro dos containers (veja [docs/docker.md](docs/docker.md#-testes)). Sem Docker:

```bash
# Backend (node:test)
cd apps/backend
npm test

# Frontend
cd apps/frontend
npm run lint
npm run test
npm run build
npm run test:e2e   # Playwright: fluxo de agendamento público (API simulada, usa o Google Chrome instalado)
```

O workflow `.github/workflows/ci.yml` executa exatamente esses comandos com Node 22 em `push` e `pull_request`, usando `npm ci` e cache de dependências.

## 🏢 Arquitetura multi-tenant

O NAVAL utiliza uma arquitetura multi-tenant: diferentes barbearias compartilham a mesma aplicação, cada uma com seus próprios usuários autorizados, configurações, serviços, clientes, agendamentos, financeiro e produtos.

O isolamento é implementado com referências ao estabelecimento (`barbershop_id`) e políticas de Row Level Security (RLS) do PostgreSQL.

## 💰 Modelo de negócio

O NAVAL é vendido como SaaS com assinatura mensal de **R$ 35,00**, cobrada pelo [Asaas](https://www.asaas.com) (cartão de crédito ou Pix).

- Barbearia nova começa **sem acesso** até pagar a primeira mensalidade (sem período de teste).
- Mensalidade em atraso: 7 dias de tolerância com aviso no painel; depois o painel e a página pública de agendamento ficam bloqueados.
- O dono cancela em **Configurações → Assinatura**: a assinatura é apagada no Asaas (nada mais é cobrado) e o acesso continua até o fim do período pago.
- Reativar ainda dentro do período pago: com **cartão**, o dono cadastra o cartão no Checkout do Asaas e a primeira cobrança acontece só no fim do período; com **Pix**, a próxima cobrança é gerada para o fim do período.
- Barbearias que já existiam quando a migration `202611290004_billing_subscriptions.sql` foi aplicada ficam isentas.

### Configurar a cobrança (Asaas)

1. Crie uma conta no [sandbox do Asaas](https://sandbox.asaas.com) e gere a chave da API.
2. Preencha em `apps/backend/.env`: `ASAAS_API_KEY`, `ASAAS_BASE_URL` (sandbox por padrão), `ASAAS_WEBHOOK_TOKEN` e `SUPABASE_SERVICE_ROLE_KEY` (usada só pelo módulo de cobrança; ver `AGENTS.md`). A chave do Asaas começa com `$`: escreva-a entre aspas simples (`ASAAS_API_KEY='$aact_...'`), senão o Docker Compose apaga o valor. Depois de editar o `.env`, rode `./naval restart`.
3. No painel do Asaas, crie um webhook para `https://<sua-api>/webhooks/asaas` (com o caminho `/webhooks/asaas`, não só o domínio; atrás do nginx de produção a API fica em `/api`, então o endereço é `https://<domínio>/api/webhooks/asaas`) com o mesmo token e os eventos de cobrança (`PAYMENT_CREATED`, `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE`). `PAYMENT_CREATED` liga na hora a assinatura criada pelo Checkout de reativação com cartão. Preencha também `API_PUBLIC_URL` com o mesmo endereço público da API, sem `/webhooks/asaas` (em produção: `https://<domínio>/api`). Em desenvolvimento, exponha o backend com um túnel (`cloudflared` ou `ngrok`).
4. Aplique no Supabase, em ordem, as migrations `202611290004` a `202611290007` e `202611300001` (esta última faz o banco recusar dados do painel a quem não tem assinatura).

Se um webhook se perder (túnel fora do ar, URL errada), o pagamento não fica preso: enquanto a assinatura está pendente ou em atraso, a consulta de status (`GET /billing`, usada pela tela de assinatura a cada 5 s) confere os pagamentos no Asaas e aplica o que já foi pago.

Sem `ASAAS_API_KEY`, a tela de assinatura responde que a cobrança ainda não está configurada, e a API avisa na subida quais variáveis de cobrança faltam.

### Painel admin

O painel (`/admin/barbershops`) lista as barbearias e permite ajustar o status da assinatura (ativa, inadimplente, cancelada, isenta). Só abre para usuários com `app_metadata.role = 'admin'` no Supabase Auth. Para promover uma conta, no SQL Editor do Supabase:

```sql
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'
 where email = 'seu-email@exemplo.com';
```

A pessoa precisa sair e entrar de novo para o token trazer o papel. O link "Admin" aparece no menu lateral só para admins.

A aba **Indicações** (`/admin/referrals`) cria links de indicação e mostra, para cada um, quantas barbearias se cadastraram, quantas estão em teste, pagando ou canceladas e o total recebido. Exige a migration `202612280002_referral_links.sql`.

## 🎨 Identidade visual

Direção visual **Dark Premium**:

- Preto e grafite como cores predominantes.
- Detalhes em dourado.
- Interface minimalista.
- Bordas arredondadas.
- Tipografia moderna.
- Design responsivo.

## 📌 Propósito

Mais do que um projeto de portfólio, o NAVAL é uma iniciativa com objetivo comercial: desenvolver um produto real, resolver problemas de negócios locais e construir uma fonte de renda recorrente.

**NAVAL — Gestão, estilo e praticidade para barbearias.** 💈
