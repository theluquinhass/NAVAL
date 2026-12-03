# Revisão do site — appnaval.com

**Data:** 2026-12-02 · **Versão revisada:** `4fbbb39` (produção = master)
**Escopo:** site em produção (cabeçalhos, erros, SEO, Lighthouse), código (backend, frontend, banco), dependências, CI e operação.
**Decisão:** sem falha de código crítica. Há 1 risco crítico de operação (conta demo com admin) e 3 falhas altas de produto (recuperação de senha, e-mail de autenticação, página em branco).

## O que está bem
- Cabeçalhos de segurança presentes: HSTS, nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy. http/www redirecionam para https://appnaval.com.
- CORS recusa outras origens (preflight de `evil.com` → 403).
- O limite de requisições **não** é burlável com `X-Forwarded-For` falso: 125 leituras com IPs forjados deram 120×200 e 5×429.
- `npm audit`: 0 vulnerabilidades no backend e no frontend.
- Lighthouse mobile (início e `/book/barbearia-demo`): Acessibilidade 100, Boas práticas 100, SEO 91.
- Tudo verde: backend 317 testes, frontend 200 + 16 e2e, RLS ok, CI verde nos últimos commits.
- Nenhum `console.log` de depuração nem TODO/FIXME no código; maior arquivo com 414 linhas.

## Achados

### CRÍTICO
**C1. A conta de demonstração é admin.**
- `demonstrativo@gmail.com` tem papel admin, e a senha já circulou em conversa.
- Se a conta for mostrada ou entregue a clientes em potencial, qualquer um com ela abre `/admin/barbershops` e pode marcar barbearias reais como ativas, isentas, canceladas ou em teste.
- **Correção:** criar uma conta admin separada (só sua), tirar o papel admin da demo e trocar a senha da demo.

### ALTO
**A1. Recuperação de senha não funciona.**
- A tela de login não tem "Esqueci minha senha"; o único envio está em Configurações › Conta, que exige estar logado (`pages/Dashboard/Settings/AccountPanel.jsx:20`).
- O link do e-mail volta para `/login` (`redirectTo: …/login`), e nada trata o evento `PASSWORD_RECOVERY` (`contexts/AuthContext.jsx:26`). A pessoa entra logada pela sessão de recuperação e nunca define a nova senha.
- **Correção:**
  - link "Esqueci minha senha" no login, com uma tela pedindo o e-mail;
  - rota `/redefinir-senha` que trata `PASSWORD_RECOVERY` e chama `supabase.auth.updateUser({ password })`, com a confirmação de senha já usada no cadastro;
  - adicionar a URL nas Redirect URLs do Supabase.

**A2. E-mail de autenticação sem SMTP próprio** (pendência conhecida).
- O serviço de e-mail padrão do Supabase envia poucos e-mails por hora. Com alguns cadastros no mesmo dia, a confirmação de conta e a redefinição de senha param de chegar.
- **Correção:** configurar SMTP (Resend, Brevo, Amazon SES ou outro) no NAVALDB › Auth, com remetente `@appnaval.com` (SPF/DKIM no DNS) e templates em pt-BR.
- *Verificar no painel do Supabase; não dá para confirmar pelo código.*

**A3. Página inexistente fica em branco.**
- `https://appnaval.com/qualquer-coisa` carrega um `#root` vazio, verificado no navegador.
- `App.jsx` não tem rota `*`. Um link de agendamento digitado errado mostra tela branca.
- **Correção:** rota `*` com página "Página não encontrada" e links para o início ou o login.

### MÉDIO
**M1. Sem Content-Security-Policy** (`apps/frontend/nginx.conf`). É a principal defesa extra contra XSS.
- **Correção:** começar com `Content-Security-Policy-Report-Only`. Ajustes necessários:
  - `script-src 'self'` mais o hash do script inline de tema do `index.html`;
  - `connect-src 'self' https://<projeto>.supabase.co`;
  - `img-src 'self' data:`, `font-src 'self'`, `frame-ancestors 'none'`.
- Depois de alguns dias sem violações, passar para o modo que bloqueia.

**M2. `robots.txt` e `sitemap.xml` não existem.** O fallback do SPA devolve HTML nesses endereços, e o Lighthouse aponta "robots.txt is not valid" (SEO 91).
- **Correção:** `public/robots.txt` liberando `/` e `/book/` e bloqueando `/dashboard`, `/admin`, `/assinatura`, `/setup`; `public/sitemap.xml` com a página inicial.

**M3. O link de agendamento compartilhado não mostra o nome da barbearia.**
- Todas as páginas têm o mesmo `<title>` e o mesmo Open Graph. No WhatsApp, o link `/book/<slug>` aparece como "NAVAL — Gestão…", e não como "Agende na Barbearia X".
- **Correção:**
  - fase 1: `document.title` por página (aba do navegador);
  - fase 2: OG por barbearia (prévia do WhatsApp), que exige meta tags no servidor, como uma rota no nginx/API que injeta o título no HTML de `/book/:slug`.

**M4. Agendamento público sem proteção contra spam além de 10 por minuto por IP.** Alguém pode encher a agenda de um cliente com reservas falsas, trocando de IP.
- **Correção:**
  - campo honeypot invisível no formulário público;
  - limite por slug e por telefone (ex.: no máximo 3 reservas futuras por telefone);
  - ação "Cancelar" já existe para limpar.
- Avaliar Cloudflare Turnstile se virar problema real.

**M5. Fonte pesada no celular.** `InterVariable.woff2` tem 344 KB e é pré-carregada junto com Fraunces; o nginx só faz gzip.
- **Correção:** subset latin (pt-BR) das duas fontes (cerca de 60–90 KB cada) e, opcionalmente, brotli no Caddy (`encode zstd gzip`).

**M6. CI não roda a suíte de RLS nem o build das imagens Docker.** Uma migration que quebre RLS ou um Dockerfile quebrado só aparece no deploy.
- **Correção:** job com `supabase/run_rls_tests.sh` (Docker disponível no runner) e `docker compose -f compose.prod.yaml build`.

**M7. Sem monitoramento nem alerta.** Se a API cair ou o webhook do Asaas falhar, ninguém fica sabendo.
- **Correção:**
  - monitor de uptime em `/api/health` e na página inicial (UptimeRobot ou Better Stack, grátis);
  - rastreio de erros no frontend e no backend (Sentry, grátis até um limite);
  - conferir a política de backup do plano do Supabase (PITR ou backups diários) e anotar no `docs/deploy.md`.

**M8. Rotas de API inexistentes respondem 401 "Acesso negado", sem `code`, em vez de 404.**
- O `authMiddleware` é montado antes do handler 404 (`apps/backend/src/app.js:108-124`). As respostas de `authMiddleware`/`adminAuthMiddleware` também não têm `code`, diferente do resto da API.
- **Correção:** montar os routers autenticados por prefixo ou deixar o 404 passar antes da autenticação; padronizar `{ error, code: 'UNAUTHORIZED' }`.

### BAIXO
- **B1.** HSTS sem `includeSubDomains` (e sem `preload`). Adicionar depois de confirmar que todos os subdomínios usam HTTPS.
- **B2.** Atualizações menores disponíveis: vite 8.4.1, axios 1.22, supabase-js 2.120, react-router 7.18.7, playwright 1.65.2. Sem vulnerabilidade; atualizar junto com uma rodada de testes.
- **B3.** Teste grátis vencido: a tela `/assinatura` diz "Seu painel está bloqueado… Assine de novo". Ajustar o texto para "Seu teste grátis terminou".
- **B4.** Risco aceito do cancelamento de agendamento: um pagamento registrado no mesmo instante do cancelamento pode passar.
- **B5.** A resposta pública de disponibilidade inclui o `id` interno da barbearia. É inofensivo (RLS protege), mas pode ser omitido.

## Plano de implementação

### Fase 1 — Urgente (antes de divulgar para mais barbearias)
| # | Item | Achado | Esforço |
|---|---|---|---|
| 1 | Conta admin separada; demo sem admin e com senha nova | C1 | 15 min (SQL + painel) |
| 2 | SMTP próprio no Supabase Auth + templates pt-BR | A2 | 1 h (configuração + DNS) |
| 3 | Fluxo "Esqueci minha senha" + `/redefinir-senha` | A1 | 0,5 dia (TDD) |
| 4 | Página 404 no frontend | A3 | 1 h |

### Fase 2 — Segurança e operação
| # | Item | Achado | Esforço |
|---|---|---|---|
| 5 | CSP em Report-Only → bloqueio | M1 | 2 h + observação |
| 6 | Monitor de uptime + Sentry + conferir backup | M7 | 2 h |
| 7 | CI com RLS e build Docker | M6 | 1 h |
| 8 | 404 real na API + `code` nas respostas de autenticação | M8 | 1 h |
| 9 | Anti-spam no agendamento público (honeypot + limite por telefone) | M4 | 0,5 dia |

### Fase 3 — Crescimento, SEO e desempenho
| # | Item | Achado | Esforço |
|---|---|---|---|
| 10 | robots.txt + sitemap.xml | M2 | 30 min |
| 11 | Títulos por página; depois OG por barbearia no link de agendamento | M3 | 1 h / 0,5 dia |
| 12 | Subset das fontes + brotli no Caddy | M5 | 1 h |
| 13 | Atualizar dependências, HSTS includeSubDomains, texto do teste vencido | B1–B3 | 1 h |

Cada item de código segue o fluxo de sempre: teste primeiro, implementação, lint, testes, build e e2e, depois commit e deploy. As fases 1.1 e 1.2 são configuração (Supabase e DNS) e ficam com você, com o passo a passo dado na hora.
