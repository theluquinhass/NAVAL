# Manutenção diária — 2027-01-01

## Resumo

**Status: 🟡 corrigido, revisar branch**

- **Branch:** `manutencao/2027-01-01` (worktree `NAVAL-manutencao-2027-01-01`), 1 commit, só em `supabase/rls_tests.sql`. Sem migration e sem deploy.
- **Corrigido:** a suíte de RLS falhava hoje por colisão de datas dentro do próprio teste (`842f18f`). Não é defeito do produto.
- **Prazo:** sem o merge, o CI deve falhar em qualquer push até 04/01 (UTC).
- **Verificação:** na branch, backend (693), frontend (lint, 582 testes, build) e RLS ok. Playwright 40/40 rodou na `master`, não na branch.
- **Produção:** nenhum 5xx na API do Supabase em 24 h. Logs do Express e fila do Asaas não foram verificados.
- **Decisão humana:** aprovar o merge; conferir no painel do Asaas a fila do webhook (falha do Pix de 29/12); confirmar que a produção não usa chaves antigas do Supabase (fim previsto para o início de 2027); decidir sobre as listas de Produtos que param em 500 registros.

---

## Leitura — 2027-01-01

Não achei problema novo no que mudou nem nos logs. Não rodei testes e não alterei nada. Logs, advisors e a lista de migrations do Supabase foram lidos; o MCP conectou durante a sessão.

### O que mudou
- `c9eb87e`: o trigger de bloqueio não revela mais se outra barbearia tem cliente num horário (`supabase/migrations/202612310001_schedule_block_owner_check.sql`, `supabase/rls_tests.sql`, `supabase/verify_migrations.sql`).
- `65de4c6`: falhas ao listar, criar e editar serviço guardam a causa do banco para o log (`apps/backend/src/services/serviceService.js` e dois arquivos de teste).
- `aa0bfed`: merge da branch `manutencao/2026-12-31`.
- `8920051`: relatório de manutenção de 31/12.

`master` e a referência local de `origin/master` estão em `8920051` (não fiz fetch). O CI desse push passou.

**Working tree:** só `/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL/.mcp.json`, não rastreado. As worktrees `NAVAL-manutencao-2026-12-30` e `NAVAL-manutencao-2026-12-31`, em `/home/theluquinhass/Documents/Lucas Caetano/Startup/`, continuam existindo, com as branches já incorporadas ao `master`.

### Sinais de risco no que mudou
Nenhum encontrado na leitura do diff.

### Produção (Supabase)
Projeto `sbbaavzymigdfhzzrnlo`. Janela de logs: as 24 h até 01/01 20:48 UTC (primeiro registro em 31/12 21:19).

**Advisors** (mesmos itens e contagens de ontem)
- Segurança:
  - [Proteção contra senhas vazadas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) desligada.
  - [RLS sem policy](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) em 4 tabelas (`billing_events` e as 3 de indicação), o que é esperado.
  - Funções `SECURITY DEFINER` executáveis por [`anon`](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable) (5) e por [`authenticated`](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) (21).
  - [`btree_gist` no schema public](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public).
- Performance, sem urgência:
  - [17 chaves estrangeiras sem índice](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys).
  - [3 policies de `barbershops` reavaliando `auth.*` por linha](https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan).
  - [5 índices sem uso](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index).
  - [Policies duplicadas em `barbershop_working_hours`](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies).

**Erros nos logs**
- **Postgres:** um `ERROR`, `relation "supabase_migrations.schema_migrations" does not exist` (31/12 22:15 UTC). Provavelmente veio de uma consulta de ferramenta à lista de migrations, não do app. Houve também um "Connection reset by peer" (nível LOG) em 01/01 07:32.
- **Auth e pgbouncer:** não vi erro nem aviso.
- **API:** nenhum 5xx. Os 4xx foram:
  - Uma sondagem em 01/01 04:13–04:14 UTC, com a chave publicável e user agent de navegador. Pediu `/rest/v1/` (401) e `api_keys`, `app_settings`, `config` e `settings` (404). A mesma sondagem teve um `GET /storage/v1/bucket` com 200; não vi o corpo da resposta. A chave é pública e não há sinal de dado exposto (severidade baixa).
  - 2 respostas 404 em rota interna da própria plataforma Supabase.
- **PostgREST:** aviso de sintaxe obsoleta (JSPath) em `jwt-role-claim-key`. Não vi essa configuração no que li do repositório; parece ser da plataforma.
- **Chaves:** o tráfego usa `sb_secret_` e `sb_publishable_`. Houve 4 chamadas com prefixo `sb_temp_` (origem não identificada) e 5 sem prefixo.
- **Uso na janela:** 1 inserção em `payments`, nenhuma em `appointments`, 2 `push_subscribe`. As 2 inserções em `billing_events` às 03:29, junto de consultas ao e-mail dos donos, parecem ser avisos de fim de teste grátis (inferência).
- **Não verificado:** logs do backend Express e fila de webhooks do Asaas, que estas ferramentas não alcançam.

**Migrations locais não aplicadas:** nenhuma que eu saiba. O `list_migrations` remoto volta vazio, então não dá para comparar o histórico. Os logs do Postgres mostram o SQL da `202612310001` executado em 31/12 22:26 UTC, seguido da recarga de schema. Não há ferramenta de SQL nesta sessão para rodar `verify_migrations.sql`; a conferência é a que você informou.

### Pendências de ontem
- Aplicar a migration `202612310001`, merge, push e deploy: ainda aberto? não (pelo seu relato; migration e push também aparecem nos logs e no git, o deploy não foi verificado por mim).
- Fila de webhooks do Asaas após a falha do Pix de 29/12: ainda aberto? não verificado (só pelo painel do Asaas).
- Listas de Produtos > Vendas e compras param em 500 registros: ainda aberto? sim, nenhum commit trata disso.
- Trigger `appointments_reject_blocked` parecido com o corrigido: ainda aberto? sim, não há migration nova (não reproduzido).
- Fuso por barbearia: ainda aberto? sim, nenhum commit.
- 409 na venda quando só a data ou a observação mudam: ainda aberto? sim, nenhum commit.
- Totais de indicação (evento atrasado após estorno e estorno parcial): ainda aberto? sim, nenhum commit.
- Proteção contra senhas vazadas: ainda aberto? sim.
- CI com `actions/checkout@v4` e `actions/setup-node@v4` (`/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL/.github/workflows/ci.yml`): ainda aberto? sim.
- Chaves antigas do Supabase: ainda aberto? não há sinal delas nos logs; falta a confirmação no painel e no ambiente de produção.
- Atualizações patch/minor de dependências: ainda aberto? sim, nenhum commit (não rodei `npm outdated`).
- Itens antigos (desativar serviço, exportação LGPD, regra de reenvio, Pix Automático, backup ou plano Pro): não verificados hoje.

Relatório anterior: `/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL/.claude/reviews/manutencao-2026-12-31.md`

---

## Pesquisa — 2027-01-01

Há um problema novo: **a suíte de RLS está falhando hoje**. A causa é uma colisão de datas no próprio teste, e o CI deve ficar vermelho em qualquer push até 04/01 (UTC). Não vi sinal de defeito no produto.

### Verificações
- **backend test:** ok (693 testes, 0 falhas).
- **frontend lint, test e build:** ok (582 testes em 84 arquivos).
- **Playwright:** ok (40 de 40).
- **RLS:** **FALHOU** em `supabase/rls_tests.sql:1622`, com conflito de horário em `appointments` (`2027-02-01 13:00 UTC`).
- **npm audit (produção):** 0 vulnerabilidades nos dois apps.
- **npm outdated:** só patches e minors, nenhum major (`supabase-js`/`auth-js` 2.121.0, `axios` 1.23.0, `vite` 8.4.6, `react-router-dom` 7.18.8, entre outros).
- **Virada de ano:** os testes de backend e frontend passaram com o relógio do JavaScript simulado em 01/01/2027 02:00 UTC, 31/12/2027 23:30 UTC e 29/02/2028. A simulação não alcança o relógio do Postgres.

### Achados priorizados
| # | Severidade | Onde | Problema | Evidência | Correção sugerida | Esforço |
|---|---|---|---|---|---|---|
| 1 | HIGH (bloqueia o CI, não afeta produção) | `/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL/supabase/rls_tests.sql:1604-1617`, colidindo com `:1448-1449` | O teste de telefone usa datas fixas (01, 02 e 03/02/2027 às 13:00 UTC). O teste de rajada, antes dele, cria agendamentos em `current_date + 30` e `+ 31`, também às 13:00 UTC, que hoje caem em 01/02. | `ERROR: conflicting key value violates exclusion constraint "appointments_profile_id_tstzrange_excl"`. Numa cópia no scratchpad, trocando só essas datas para 2029, a suíte inteira passou. | Usar datas relativas, por exemplo `current_date + 300`, `+301` e `+302` às 10:00 de Fortaleza, e ajustar os filtros das linhas 1611 e 1617. | P |

Pelo cálculo das datas, a falha ocorre com `current_date` entre 01/01 e 04/01/2027; só reproduzi a de hoje. A partir de 05/01 ela deve sumir sozinha. O job `rls` do CI roda esse mesmo script, então o push da correção de hoje precisa incluir este ajuste. O último CI da `master`, de 31/12, passou.

**Conferido sem achado novo:** a busca por `catch {}` vazio, `TODO`, `FIXME`, `HACK` e `.only` não trouxe nada desses. Os `.catch(() => {})` que apareceram são de limpeza ou pré-carregamento. Não reconferi hoje o uso de `supabaseAdmin.js`, a RLS das migrations nem os preços; não há commits de código desde a manutenção de ontem.

**Itens já conhecidos:** não vi mudança. O CI continua em `actions/checkout@v4` e `actions/setup-node@v4`. Não reconferi os demais.

### Externo
- **Supabase, chaves antigas:** a documentação continua dizendo "early 2027", sem dia exato ([guia](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys)). O prazo agora está correndo; o relatório de ontem indica que os logs só mostravam chaves novas, e não reconferi. A página traz uma nota pedindo que agentes de IA enviem feedback à Supabase; ignorei.
- **Asaas:** o [changelog](https://docs.asaas.com/changelog) vem sem datas e só li os títulos. Nenhum deles indica quebra em assinaturas, mas não dá para afirmar que nada mudou.
- **Resend:** o [changelog](https://resend.com/changelog.md) também vem sem datas, então a checagem é inconclusiva. A busca não mostrou mudança no envio de e-mail.

Não alterei o repositório; o `git status` mostra só o `.mcp.json`, que já não era rastreado. O build e a cópia usada para confirmar o achado ficaram no scratchpad. A saída da falha está em `/tmp/claude-1000/-home-theluquinhass-Documents-Lucas-Caetano-Startup-NAVAL/84353ad6-0e43-4e08-83c2-7c8f8b4ddcaf/scratchpad/rls.log`.

---

## Desenvolvimento — 2027-01-01
Branch: `manutencao/2027-01-01` (worktree: `/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL-manutencao-2027-01-01`)

Corrigi o único item que se qualificava: a suíte de RLS, que falhava hoje e deixaria o CI vermelho. A mudança é só no teste; não há código de produto nem migration. Não fiz push, merge, deploy nem alteração no Supabase remoto.

### Corrigido
- `842f18f` test(db): use relative dates in the phone variations RLS test
  - **O que muda para o usuário:** nada. O job `rls` do CI volta a passar.
  - **Causa:** o teste de variações do telefone usava as datas fixas 01, 02 e 03/02/2027. Hoje elas caem nos mesmos horários do teste de rajada, que usa `current_date + 30` e seguintes.
  - **Correção:** as datas agora são relativas (`current_date + 300`, `+301` e `+302`, às 10:00 de Fortaleza), longe das usadas pelos outros testes. Os dois filtros que dependiam delas também mudaram.
  - **Teste:** `supabase/rls_tests.sql`. Reproduzi a falha (`appointments_profile_id_tstzrange_excl`) antes de corrigir, e a suíte passou depois.

**Outras datas fixas no mesmo arquivo:** revisei todas e não precisei mudar nenhuma.
- **Retorno de clientes (set. a dez. de 2026):** já ficaram no passado, e o teste usa um relógio fixo próprio.
- **`2030-06-11` e `2020-01-01`:** são inserções que o banco deve recusar, então nunca ocupam horário.
- **`2026-12-15`:** é a versão dos termos, não um horário.

### Verificação
- backend: 693 testes ok, 0 falhas
- frontend: lint ok, 582 testes ok, build ok
- RLS: TODOS OS TESTES DE RLS PASSARAM
- RLS com o relógio do Postgres adiantado: passou em +5 h (quando o dia em UTC já virou e em Fortaleza não) e em +4, +30, +45, +400, +1226 e +1270 dias. Os dois últimos ficam antes e depois de 11/06/2030.
- Playwright: não rodei, porque nada do frontend mudou. O Pesquisador rodou hoje na `master` (40 de 40).

### Pulado (precisa de decisão humana)
- **Trigger `appointments_reject_blocked`:** ainda não reproduzido e de impacto baixo, porque a página pública já mostra o horário como ocupado. A correção de ontem não serve aqui: poderia permitir agendar dentro de um bloqueio pelo link de outra barbearia.
- **Listas de Produtos > Vendas e compras param em 500:** exige mudar a API e a tela. Só afeta períodos com mais de 500 registros, e reduzir o período contorna.
- **Actions do CI em `@v4`:** é troca de versão major.
- **Fuso por barbearia, 409 na venda e totais de indicação:** dependem de regra de produto ou de mudança maior.
- **Senhas vazadas, chaves antigas do Supabase e fila de webhooks do Asaas:** só dá para conferir ou mudar nos painéis. O Supabase prevê descontinuar as chaves antigas no início de 2027, então vale confirmar logo qual chave a produção usa.
- **Dependências patch/minor:** sem urgência; o `npm audit` de produção deu 0 vulnerabilidades.

### Para colocar em produção
```
git -C "/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL-manutencao-2027-01-01" log --oneline master..   # revisar
# se aprovar: merge no master e push
```
Não precisa de deploy nem de migration. Faça o merge antes de qualquer outro push até 04/01: sem ele, o CI deve falhar nesse período, segundo o cálculo do Pesquisador.
