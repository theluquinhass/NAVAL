# Manutenção diária — 2026-12-30

## Resumo
- **Status:** 🟡 corrigido, revisar a branch. A produção está bem, mas a `master` atual falha no CI até o merge.
- **Causa:** testes com a data fixa 29/12/2026 venceram hoje, e um teste do banco falhava em certa faixa da tarde. O erro era dos testes, não do produto.
- **Branch:** `manutencao/2026-12-30` (worktree `../NAVAL-manutencao-2026-12-30`), sem migration e sem push:
  - `177c8ce`: relógio fixo nos testes de cobrança.
  - `d7249b8`: datas relativas no teste de assinatura do Playwright.
  - `97841a5`: o teste de bloqueio entre barbearias não depende mais da hora.
  - Verificação: backend 692 testes ok; frontend lint, 582 testes e build ok; Playwright 40 ok; RLS ok.
- **Produção:** nenhum 5xx na API do Supabase. Só mudaram testes, então não precisa de deploy.
- **Precisa de você:**
  1. **Merge e push desta branch antes de qualquer outro push.**
  2. **Supabase:** conferir se a `SUPABASE_SERVICE_ROLE_KEY` de produção já é `sb_secret_`. As chaves antigas acabam no início de 2027 e, sem a troca, cobrança, admin e avisos param.
  3. **Asaas:** conferir a fila de webhooks depois da falha do Pix de 29/12, se ainda não conferiu.
  4. **Bloqueio de horário (LOW):** um dono logado consegue descobrir se outra barbearia tem cliente num horário. A correção exige migration. Os horários ocupados já são públicos.
  5. **Continuam pendentes:** fuso por barbearia, 409 na venda, senhas vazadas, totais de indicação, actions do CI em `@v4`, e os itens antigos não reconferidos hoje.

---

# Relatório do Leitor

## Leitura — 2026-12-30

Não achei erro grave no que mudou nem nos logs do Supabase. Não rodei nenhum teste.

### O que mudou
Commits das últimas 26 h. `master` está em `98c4d61`, igual à referência local de `origin/master` (não fiz fetch). Li o diff do código e dos testes.

- `39ac17a`: o histórico do cliente ganha "Tentar novamente", e o erro antigo some quando ele recarrega (`apps/frontend/src/pages/Dashboard/Customers/index.jsx`, `Customers.test.jsx`).
- `8c66289`: o total da venda passa a ser somado em centavos e aparece como "Total estimado" (`apps/frontend/src/pages/Dashboard/Products/Finance/SaleForm.jsx`).
- `f6bd60b`: `nodemon` 3.1.15, `minimatch` 11 e `brace-expansion` 5.1.6, todos dependências de desenvolvimento (`apps/backend/package-lock.json`).
- `5a48b64` (merge da manutenção) e `98c4d61` (relatório de 29/12).

O relatório de ontem sugeria esperar alguns dias antes de publicar o `f6bd60b`, mas ele já está no `master`.

**Working tree:** só `/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL/.mcp.json` não rastreado (configuração do MCP do Supabase com `read_only=true`, sem segredo). A worktree de manutenção de ontem não aparece mais.

### Sinais de risco no que mudou
Nenhum. As duas correções de tela são pequenas e têm teste, e a troca de dependências não afeta produção.

### Produção (Supabase)
Projeto `sbbaavzymigdfhzzrnlo`. Logs de 29/12 21:30 a 30/12 17:20 UTC.

**Advisors** (mesmos itens e contagens de ontem)
- Segurança:
  - [Proteção contra senhas vazadas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) continua desligada.
  - [RLS sem policy](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) em 4 tabelas (`billing_events` e as 3 de indicação), o que é esperado.
  - Funções `SECURITY DEFINER` executáveis por [`anon`](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable) (5) e [`authenticated`](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) (21).
  - [`btree_gist` no schema public](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public).
- Performance, sem urgência:
  - [17 chaves estrangeiras sem índice](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys)
  - [3 policies de `barbershops` reavaliando `auth.*` por linha](https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan)
  - [5 índices sem uso](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index)
  - [policies duplicadas em `barbershop_working_hours`](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies)

**Erros nos logs**
- API do Supabase: nenhum 5xx. Os únicos 4xx são 5 de uma varredura (um 401 e quatro 404).
- Varredura: 29/12 23:31 UTC, origem AU, navegador declarado Firefox, mesmos caminhos da de ontem (`config`, `api_keys`, `settings`, `app_settings`, raiz do REST e `/storage/v1/bucket`). A lista de buckets respondeu 200; não vi o conteúdo. Não vi dado exposto.
- Auth: nenhum erro nem aviso.
- Postgres: um "Connection reset by peer" (nível LOG) em 30/12 07:36 UTC.
- Uso: 6 inserções em `appointments`, 1 pagamento e 10 logins.
- Não verificado: logs do backend Express e a fila de webhooks do Asaas, que estas ferramentas não alcançam.

**Migrations locais não aplicadas:** nenhuma nova desde ontem. `list_migrations` remoto volta vazio, então não dá para comparar o histórico. Os advisors mostram que as duas de 28/12 estão aplicadas (tabelas de indicação e `p_idempotency_key`). Não reconferi as anteriores uma a uma.

### Pendências de ontem
- Histórico do cliente sem "tentar novamente": ainda aberto? não (`39ac17a`).
- Total da venda em ponto flutuante e rótulo errado: ainda aberto? não (`8c66289`).
- Alertas do `nodemon`: ainda aberto? não (`f6bd60b`).
- Fila de webhooks do Asaas depois do incidente de Pix: ainda aberto? não verificado; precisa olhar no painel do Asaas.
- Fuso por barbearia (AM, MT, MS, RO, RR, AC): ainda aberto? sim, nenhum commit do período trata disso.
- 409 na venda quando só a data ou a observação mudam: ainda aberto? sim, nenhum commit do período trata disso.
- Proteção contra senhas vazadas: ainda aberto? sim.
- CI com `actions/checkout@v4` e `actions/setup-node@v4` (`.github/workflows/ci.yml`): ainda aberto? sim.
- Totais de indicação (evento atrasado após estorno e estorno parcial): ainda aberto? sim, nenhum commit do período trata disso.
- Itens antigos (desativar serviço, exportação LGPD, regra de reenvio, Pix Automático, chave `sb_secret_`, backup ou plano Pro): não verificados hoje.

Relatório anterior: `/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL/.claude/reviews/manutencao-2026-12-29.md`

---

# Relatório do Pesquisador

## Pesquisa — 2026-12-30

O CI vai falhar no próximo push: testes com a data `2026-12-29` fixa venceram hoje. Pelas falhas e pelo código, é problema nos testes, não no produto.

### Verificações
- **backend test:** ok (692 testes, 0 falhas).
- **frontend lint:** ok.
- **frontend test:** FALHOU (4 de 582, em 2 arquivos).
- **frontend build:** ok.
- **Playwright:** FALHOU (2 de 40): "dono cancela o plano nas configurações", em mobile e desktop.
- **RLS:** FALHOU às 15:2x de Fortaleza, em `B cria bloqueio na agenda de A: esperava SQLSTATE 42501, vi PT409`. Numa cópia no scratchpad, mudando só o intervalo desse teste, a suíte inteira passou.
- **npm audit (produção):** 0 vulnerabilidades nos dois apps.
- **npm outdated:** só patches e minors.
  - Backend: `@supabase/supabase-js` e `nodemon`.
  - Frontend: `vite`, `axios`, `@supabase/auth-js`, `react-router-dom`, `@vitejs/plugin-react`, `@playwright/test` e `globals`.

### Achados priorizados
Os caminhos são relativos a `/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL/`.

| # | Severidade | Onde | Problema | Evidência | Correção sugerida | Esforço |
|---|---|---|---|---|---|---|
| 1 | HIGH (bloqueia o CI) | `apps/frontend/src/utils/billing.test.js:14`; `apps/frontend/src/pages/Dashboard/Settings/BillingPanel.test.jsx:18` | A assinatura "ativa" dos testes tem `currentPeriodEnd: '2026-12-29'`, que agora está no passado. | `expected { label: 'Pagamento pendente' } to deeply equal { label: 'Ativa' }` e `Unable to find an element with the text: Ativa`. O último CI verde rodou em 29/12, antes de a data vencer. | Fixar o relógio (`vi.setSystemTime`) ou gerar as datas relativas a hoje, como pede o `AGENTS.md`. | P |
| 2 | HIGH (bloqueia o CI) | `apps/frontend/e2e/subscription.spec.js:5` (teste na linha 56) | Mesma data fixa. O teste espera "Próxima cobrança em 29/12/2026." e "28/12/2026". | 2 falhas, 38 ok. | Datas relativas, montando os textos esperados a partir delas, ou `page.clock`. | P |
| 3 | MEDIUM | `supabase/rls_tests.sql:1872-1876` | O teste falha conforme a hora do dia. Ele usa `now() + 60 dias` por 1 h, que bate no agendamento fixo das 15:00 no dia 60. | Pelo cálculo, falha entre 14:00 e 15:30 de Fortaleza, e o job "Banco (RLS)" do CI fica vermelho nessa janela. | Usar um dia sem fixtures (por exemplo, 100 dias), que foi o que passou na cópia. | P |
| 4 | LOW (novo) | `supabase/migrations/202612140002_*.sql` (`schedule_blocks_reject_booked`) | O trigger `before insert`, `security definer`, roda antes da checagem de RLS. Um usuário logado que tente bloquear a agenda de outra barbearia recebe PT409 se houver cliente marcado, ou 42501 se não houver. Ele também pega a trava de agenda da outra barbearia durante a transação. | A própria falha do item 3 mostra o usuário B recebendo "Já existe cliente marcado nesse intervalo." sobre a agenda de A. O impacto é baixo, porque os horários ocupados já são públicos no link de agendamento. | Em migration nova, quando `auth.uid()` não for o dono, sair do trigger sem consultar nem travar e deixar o RLS recusar. Incluir o caso na suíte. | P |

Ao corrigir os itens 1 e 3, vale fazer isso antes de qualquer outro push, inclusive o da branch de manutenção.

**Conferido sem achado:**
- Simulei o relógio em +10, +45 e +400 dias. O backend passou em todos, e no frontend só falharam os 4 testes do item 1. Não simulei o Playwright.
- As datas de fevereiro de 2027 em `rls_tests.sql` não são bomba-relógio: com elas no passado, a suíte passou.
- `supabaseAdmin.js` só é importado pelos quatro módulos permitidos.
- Não há `catch {}` vazio, `.only`, `TODO`, `FIXME` ou `HACK`.
- Os preços do frontend e do backend são iguais (35, 175, 315).
- As tabelas criadas nas migrations têm RLS. O único alerta da varredura era um falso positivo num comentário.

### Externo
- **Supabase, chaves legadas:** `anon` e `service_role` serão descontinuadas no início de 2027 ([guia](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys)). Se `SUPABASE_SERVICE_ROLE_KEY` em produção ainda for a chave antiga, cobrança, admin e avisos param quando ela for removida. Não conferi qual chave está em uso, porque não leio o `.env`. **Ação:** conferir no painel e, se for a antiga, trocar por `sb_secret_`.
- **Asaas:** o incidente de Pix de 29/12 foi resolvido às 12:53, e a página não mostra incidente em 30/12 ([status](https://status.asaas.com/)). Não vi mudança nova com impacto, mas o [changelog](https://docs.asaas.com/changelog) veio sem datas na consulta.
- **Supabase e Resend, demais mudanças:** não encontrei nada com impacto concreto ([changelog Supabase](https://supabase.com/changelog), [changelog Resend](https://resend.com/changelog)). Do Supabase li cerca de 100 mil de 115 mil caracteres. O do Resend veio sem datas, então essa checagem é fraca.

Não alterei nenhum arquivo do projeto. O `git status` continua mostrando só `.mcp.json`, que já não era rastreado.

---

# Relatório do Desenvolvedor

## Desenvolvimento — 2026-12-30
Branch: `manutencao/2026-12-30` (worktree: `/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL-manutencao-2026-12-30`)

Os três testes que derrubavam o CI foram corrigidos. Os erros estavam nos testes, então nada muda para o usuário e nenhum código do produto foi alterado.

### Corrigido
- `177c8ce` test(frontend): pin the clock in billing tests with fixed dates. A assinatura "ativa" dos testes vencia em 29/12 e hoje já contava como atrasada. Agora o relógio desses testes fica fixo em 05/12/2026. Antes eram 4 falhas; agora os 56 testes dos dois arquivos passam. Testes: `apps/frontend/src/utils/billing.test.js` e `apps/frontend/src/pages/Dashboard/Settings/BillingPanel.test.jsx`
- `d7249b8` test(e2e): use relative dates in the subscription spec. Era a mesma data vencida, no Playwright. As datas e os textos esperados agora são calculados a partir de hoje, no fuso de Fortaleza. Teste: `apps/frontend/e2e/subscription.spec.js`
- `97841a5` test(rls): stop the cross-tenant block check from depending on the time of day. O teste falhava em certa faixa da tarde, quando caía em cima de um cliente marcado às 15:00. Agora usa um dia livre e um horário fixo. Reproduzi a falha (PT409 em vez de 42501) forçando esse horário numa cópia. Teste: `supabase/rls_tests.sql`

### Verificação
- backend: 692 testes ok, 0 falhas
- frontend: lint ok, 582 testes ok, build ok
- Playwright: 40 testes ok
- RLS: TODOS OS TESTES DE RLS PASSARAM

### Pulado (precisa de decisão humana)
- **Trigger `schedule_blocks_reject_booked` responde antes da RLS:** severidade LOW e fora do limite de 3 itens. Um usuário logado consegue saber se há cliente marcado na agenda de outra barbearia, mas os horários ocupados já são públicos. A correção exige uma migration nova, aplicada no Supabase por uma pessoa. É um bom candidato para amanhã.
- **Chaves antigas do Supabase (fim previsto para o início de 2027):** confira no painel se `SUPABASE_SERVICE_ROLE_KEY` em produção ainda é a chave antiga. Se for, troque por uma `sb_secret_`, senão cobrança, admin e avisos param quando ela for removida.
- **Fuso por barbearia e totais de indicação:** envolvem regra de produto ou mudança maior.
- **409 na venda quando só a data ou a observação mudam:** os relatórios de hoje não trazem evidência nova, e depende de definir a regra de reenvio.
- **Proteção contra senhas vazadas e fila de webhooks do Asaas:** só dá para resolver ou conferir nos painéis do Supabase e do Asaas.
- **Versões das actions do CI e atualizações patch/minor:** sem urgência; o `npm audit` de produção do Pesquisador deu 0 vulnerabilidades.

### Para colocar em produção
```
git -C "/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL-manutencao-2026-12-30" log --oneline master..   # revisar
# se aprovar: merge no master e push (docs/deploy.md)
```
Faça esse merge antes de qualquer outro push, porque o `master` atual falha no CI. Como só mudaram testes, não precisa de deploy nem de migration.

A cópia temporária do teste de RLS ficou em `/tmp/claude-1000/-home-theluquinhass-Documents-Lucas-Caetano-Startup-NAVAL/84353ad6-0e43-4e08-83c2-7c8f8b4ddcaf/scratchpad/repro` e pode ser apagada. Um hook barrou o `rm -rf`, e preferi não insistir.
