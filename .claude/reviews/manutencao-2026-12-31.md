# Manutenção diária — 2026-12-31

## Resumo
- **Status:** 🟡 2 correções de baixo risco, revisar a branch. Nada quebrado: todos os testes passaram e não houve 4xx nem 5xx na API do Supabase.
- **Branch:** `manutencao/2026-12-31` (worktree `../NAVAL-manutencao-2026-12-31`), sem push:
  - `c9eb87e`: um dono logado não descobre mais se outra barbearia tem cliente num horário. **Traz a migration `202612310001_schedule_block_owner_check.sql`.**
  - `65de4c6`: o log do servidor mostra o erro do banco quando falha listar, criar ou editar serviço. Inverte uma asserção de teste antiga; um teste novo garante que o detalhe não chega à resposta.
  - Verificação: backend 693 testes ok; frontend lint, 582 testes e build ok; RLS ok. O Playwright passou na `master` (40) e não rodou na branch, que não muda o frontend.
- **Chave do Supabase:** os logs só mostram chaves novas (`sb_secret_` e `sb_publishable_`). A preocupação de 30/12 parece resolvida.
- **Precisa de você:**
  1. Aplicar a migration no Supabase e aprovar merge, push e deploy do backend (em qualquer ordem).
  2. **Asaas:** conferir a fila de webhooks depois da falha do Pix de 29/12, se ainda não conferiu.
  3. **Produtos > Vendas e compras:** as listas param em 500 registros por período, sem aviso. Decidir se vale corrigir agora.
  4. **Continuam pendentes:** fuso por barbearia, 409 na venda, totais de indicação, senhas vazadas, actions do CI em `@v4`, trigger parecido em `appointments` (não reproduzido), e os itens antigos não reconferidos hoje.

---

# Relatório do Leitor

## Leitura — 2026-12-31

Não achei problema novo no que mudou nem nos logs. Não rodei testes e não alterei nada.

### O que mudou
Não há commits nas últimas 26 h (o último é de 30/12 às 15:25, e a leitura foi às 19:15 de hoje). Li os 5 últimos:

- `97841a5`: o teste de RLS do bloqueio entre barbearias passa a usar o dia +100 em horário fixo (`supabase/rls_tests.sql`).
- `d7249b8`: o teste e2e de assinatura usa datas relativas a hoje (`apps/frontend/e2e/subscription.spec.js`).
- `177c8ce`: relógio fixo em 05/12/2026 nos testes de cobrança (`apps/frontend/src/utils/billing.test.js`, `apps/frontend/src/pages/Dashboard/Settings/BillingPanel.test.jsx`).
- `15f64a7`: merge da branch `manutencao/2026-12-30`, com os três commits acima.
- `fa894fb`: relatório de manutenção de 30/12 (`.claude/reviews/manutencao-2026-12-30.md`).

`master` e a referência local de `origin/master` estão em `fa894fb` (não fiz fetch). O CI do push de 30/12 passou.

**Working tree:** só `/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL/.mcp.json` não rastreado. A worktree `/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL-manutencao-2026-12-30` continua existindo, já incorporada ao `master`.

### Sinais de risco no que mudou
Nenhum. Só mudaram testes e o relatório.

### Produção (Supabase)
Projeto `sbbaavzymigdfhzzrnlo`. Logs de 30/12 17:20 a 31/12 21:48 UTC.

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
- API do Supabase: nenhum 4xx nem 5xx. A varredura dos dois dias anteriores não se repetiu.
- Auth: não encontrei erro nem aviso.
- Postgres: um "Connection reset by peer" (nível LOG) em 31/12 07:23 UTC. O restante das linhas que li são checkpoints.
- Uso desde 30/12 22:19 UTC: 5 inserções em `appointments`, 9 em `payments` e 5 chamadas de token.
- Não verificado: logs do backend Express e fila de webhooks do Asaas, que estas ferramentas não alcançam.

**Migrations locais não aplicadas:** nenhuma migration nova no repositório (a última é `202612280002_referral_links.sql`). O `list_migrations` remoto volta vazio, então não dá para comparar o histórico, e não reconferi o schema.

### Pendências de ontem
- Merge e push da branch `manutencao/2026-12-30`: ainda aberto? não (`fa894fb` no `origin/master` local, CI verde).
- `SUPABASE_SERVICE_ROLE_KEY` ainda no formato antigo: ainda aberto? não, pelo que os logs mostram. As chamadas de admin e de `push_subscriptions` usam `sb_secret_`, e todas as 504 requisições da janela usam `sb_secret_` ou `sb_publishable_`. Não li o `.env`, e os logs não dizem de qual ambiente veio cada chamada.
- Fila de webhooks do Asaas após a falha do Pix de 29/12: ainda aberto? não verificado (só pelo painel do Asaas).
- Trigger `schedule_blocks_reject_booked` responde antes do RLS (LOW): ainda aberto? sim, não há migration nova.
- Fuso por barbearia: ainda aberto? sim, nenhum commit trata disso.
- 409 na venda quando só a data ou a observação mudam: ainda aberto? sim, nenhum commit trata disso.
- Totais de indicação (evento atrasado após estorno e estorno parcial): ainda aberto? sim, nenhum commit trata disso.
- Proteção contra senhas vazadas: ainda aberto? sim.
- CI com `actions/checkout@v4` e `actions/setup-node@v4` (`.github/workflows/ci.yml`): ainda aberto? sim.
- Atualizações patch/minor de dependências: ainda aberto? sim, nenhum commit desde então (não rodei `npm outdated`).
- Itens antigos (desativar serviço, exportação LGPD, regra de reenvio, Pix Automático, backup ou plano Pro): não verificados hoje.

Relatório anterior: `/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL/.claude/reviews/manutencao-2026-12-30.md`

---

# Relatório do Pesquisador

## Pesquisa — 2026-12-31

Não achei problema novo grave. Todas as verificações passaram e o último CI da `master` (30/12) está verde.

### Verificações
- **backend test:** ok (692 testes, 0 falhas).
- **frontend lint, test e build:** ok (582 testes em 84 arquivos).
- **Playwright:** ok (40 de 40).
- **RLS:** ok (`TODOS OS TESTES DE RLS PASSARAM`).
- **npm audit (produção):** 0 vulnerabilidades nos dois apps.
- **npm outdated:** só patches e minors, nenhum major.
  - Backend: `@supabase/supabase-js` 2.121.0 e `nodemon` 3.1.15.
  - Frontend: `vite`, `axios`, `react-router-dom`, `@supabase/auth-js`, `@vitejs/plugin-react`, `@playwright/test` e `globals`.

### Achados priorizados
Os caminhos são relativos a `/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL/`.

| # | Severidade | Onde | Problema | Evidência | Correção sugerida | Esforço |
|---|---|---|---|---|---|---|
| 1 | MEDIUM (pendente, ação humana) | `apps/backend/src/config/supabaseAdmin.js` (configuração de produção) | As chaves antigas `anon` e `service_role` serão descontinuadas no início de 2027, que começa amanhã. Se produção ainda usa a antiga, cobrança, admin e avisos param quando ela for removida. | A documentação oficial diz "early 2027", sem dia exato. Não li o `.env`, então não sei qual chave está em uso. | Conferir no painel e, se for a antiga, trocar por `sb_secret_` (e a `anon` pela publicável). | P |
| 2 | LOW (novo) | `apps/backend/src/services/productService.js:246-270`; `apps/frontend/src/pages/Dashboard/Products/Finance/index.jsx:38` | Em Produtos > Vendas e compras, as listas de vendas, pagamentos e compras param em 500, sem aviso. Os totais do topo contam tudo, e as vendas mais antigas somem da lista e do formulário de estorno. | O backend usa `.range(offset, offset + limit - 1)` com limite padrão 500 e não devolve o total das listas. O frontend chama `getProductFinanceOverview(from, to)` sem `offset` e não tem "carregar mais". Vi pelo código, sem reproduzir. Só afeta períodos com mais de 500 registros, e estreitar o período contorna. | Devolver os totais por lista e usar `LoadMore`, como no Financeiro. | M |
| 3 | LOW (novo) | `apps/backend/src/services/serviceService.js:16,36,57` | Falhas ao listar, criar ou editar serviço perdem a causa do banco, o que dificulta o diagnóstico em produção. | `throw new Error('SERVICE_LIST_FAILED')` não passa `{ cause: error }`, e `serviceController.js` registra `error.cause?.code`, que sai vazio. | Passar `{ cause: error }` nos três pontos, com teste. | P |
| 4 | LOW (pendente de ontem) | `supabase/migrations/202612140002_*.sql` (`schedule_blocks_reject_booked`) | O trigger responde antes da RLS, então um dono logado descobre se outra barbearia tem cliente em um horário. | Achado e reproduzido na pesquisa de 30/12. Não houve migration nova desde então. | Migration nova que sai do trigger quando o usuário não é o dono. | P |
| 5 | LOW (pendente) | `.github/workflows/ci.yml` | O CI usa actions feitas para Node 20, já descontinuado. | Aviso no run 52812724689: `actions/checkout@v4` e `actions/setup-node@v4` são forçadas a rodar em Node 24. | Atualizar as duas actions para uma versão com Node 24. | P |

**Conferido sem achado:**
- `supabaseAdmin.js` só é importado pelos quatro módulos permitidos.
- Não há `.only`, `TODO`, `FIXME`, `HACK` nem `catch {}` vazio. Os `console.log` de `server.js` são logs de operação.
- Os preços do backend e do frontend são iguais (35, 175, 315).
- A varredura de RLS nas migrations só apontou `does`, que não é nome de tabela (mesmo falso positivo de comentário de ontem).

Não simulei a virada do ano em fusos diferentes. Ontem os testes unitários passaram com o relógio adiantado em 10, 45 e 400 dias, exceto os 4 de cobrança, já corrigidos.

### Externo
- **Supabase, chaves legadas:** descontinuação no início de 2027, sem data exata; é o achado 1 ([guia oficial](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys)).
- **Supabase, demais mudanças:** não vi quebra com impacto aqui. A remoção das métricas de Auth e PostgREST da Metrics API, em 2027, só afeta quem coleta essas métricas. Li os primeiros 100 mil de 115 mil caracteres do [changelog](https://supabase.com/changelog).
- **Asaas:** sem incidente nem manutenção anunciada em 30 e 31/12 ([status](https://status.asaas.com/)). O [changelog](https://docs.asaas.com/changelog) veio sem datas, então não dá para afirmar que não há mudança nova.
- **Resend:** o [changelog](https://resend.com/changelog) também veio sem datas, então essa checagem é inconclusiva.

Não alterei código nem fiz operação de git que mude o repositório. O `git status` continua mostrando só `.mcp.json`, que já não era rastreado.

---

# Relatório do Desenvolvedor

## Desenvolvimento — 2026-12-31
Branch: `manutencao/2026-12-31` (worktree: `/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL-manutencao-2026-12-31`)

Corrigi dois itens LOW, porque não havia nada mais grave a corrigir por código. Um deles traz **uma migration nova, que você precisa aplicar**. Não fiz push, merge nem alteração no Supabase remoto.

### Corrigido
- `c9eb87e` fix(db): stop the schedule block trigger from revealing other barbershops' bookings
  - **O que muda:** um dono logado não descobre mais se outra barbearia tem cliente em um horário tentando bloqueá-lo; a recusa agora é sempre a mesma. Também deixa de segurar a trava de agenda da outra barbearia. Para o dono na própria agenda, nada muda.
  - **Migration:** `supabase/migrations/202612310001_schedule_block_owner_check.sql`. Também a incluí em `supabase/verify_migrations.sql` e conferi num Postgres local que ela aparece como PENDENTE antes e APLICADA depois.
  - **Teste:** `supabase/rls_tests.sql` (antes da correção, falhava com PT409 em vez de 42501).
- `65de4c6` fix(backend): keep the database cause when listing, creating or updating services fails
  - **O que muda:** nada na tela. O log do servidor passa a mostrar o código do erro do banco.
  - **Testes:** `apps/backend/test/serviceService.test.js` e `apps/backend/test/serviceController.test.js`.
  - **Atenção na revisão:** inverti uma asserção existente. O teste de `listServices` exigia que o erro viesse sem `cause`, para não vazar detalhe do banco. O resto do backend guarda a causa, então agora o teste exige isso, e um teste novo no controller garante que o detalhe não chega à resposta.

### Verificação
- backend: 693 testes ok, 0 falhas
- frontend: lint ok, 582 testes ok, build ok
- RLS: TODOS OS TESTES DE RLS PASSARAM
- Playwright: não rodei, porque nada do frontend mudou

### Pulado (precisa de decisão humana)
- **Chaves antigas do Supabase:** os logs lidos pelo Leitor só mostram chaves novas (`sb_secret_` e `sb_publishable_`). Falta confirmar no painel e no ambiente de produção.
- **Trigger parecido em `appointments` (`appointments_reject_blocked`):** pelo código, parece permitir descobrir se outra barbearia tem um *bloqueio* no horário. Não reproduzi. O impacto é baixo, porque a página pública já mostra esse horário como ocupado. A mesma correção não serve, já que poderia deixar um dono logado agendar pelo link de outra barbearia dentro de um bloqueio.
- **Listas de Produtos > Vendas e compras param em 500:** esforço médio, com mudança na API e na tela. Só afeta períodos com mais de 500 registros, e reduzir o período contorna.
- **Actions do CI em `@v4`:** exige troca de versão major, que não faço sem aprovação. `actions/checkout` e `actions/setup-node` já têm versões em Node 24 (v5, v6 e v7).
- **Fuso por barbearia, 409 na venda e totais de indicação:** dependem de regra de produto ou de mudança maior.
- **Senhas vazadas e fila de webhooks do Asaas:** só pelos painéis do Supabase e do Asaas.
- **Atualizações patch/minor de dependências:** sem urgência; o `npm audit` de produção do Pesquisador deu 0 vulnerabilidades.

### Para colocar em produção
```
git -C "/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL-manutencao-2026-12-31" log --oneline master..   # revisar
# se aprovar: merge no master, push e deploy do backend (docs/deploy.md)
# aplicar no Supabase: supabase/migrations/202612310001_schedule_block_owner_check.sql
# conferir (somente leitura): supabase/verify_migrations.sql
```
A migration e o deploy são independentes e podem ir em qualquer ordem.
