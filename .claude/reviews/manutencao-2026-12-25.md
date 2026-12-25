# Manutenção diária — 2026-12-25

## Resumo
- **Status:** 🟡 3 correções pequenas, revisar a branch.
- **Branch:** `manutencao/2026-12-25` (worktree `../NAVAL-manutencao-2026-12-25`). Não há migration nova.
  - `32d1301`: o nome do serviço fica limitado a 120 caracteres e a descrição a 500. Antes, um nome longo dava erro genérico.
    - Conferi em produção: dos 54 serviços, o maior nome tem 38 caracteres e a maior descrição tem 144. Nenhum é afetado.
  - `3b1b1ad`: Clientes mostra o total real e tem "Carregar mais clientes". Antes, a lista parava em 500.
  - `b60651a`: o `docs/deploy.md` passa a mandar aplicar o que o `verify_migrations.sql` marcar como pendente, em vez de uma lista feita à mão e desatualizada.
  - Verificação: backend com 674 testes ok; frontend com lint ok, 532 testes ok e build ok.
- **Produção:** `d6a94be`, sem erros do app. Já houve uso real das funções novas: 3 pagamentos com chave de idempotência e 1 bloqueio criado.
- **Decisões suas:**
  1. **Desativar serviço:** um serviço que já teve agendamento não pode ser excluído nem escondido da página pública. Quer um botão "Desativar", como nos produtos? Exige uma migration que você aplica.
  2. **Fuso por barbearia:** em cidades fora do horário de Brasília/Fortaleza (Manaus, Cuiabá, Rio Branco), o lembrete do cliente sai 1 a 2 horas adiantado. Como o NAVAL é vendido no Brasil todo, vale planejar o fuso por barbearia. É uma mudança grande.
  3. **Exportação de dados (LGPD):** ela não inclui os aceites dos Termos e da Política, nem o plano da assinatura. Exige uma migration pequena; fica para a próxima rodada se você aprovar.
  4. **Continuam pendentes:** reenvio com valor corrigido, Pix Automático nas assinaturas antigas, senhas vazadas, chave `sb_secret_` e backup.

---

## Relatório do Leitor

### O que mudou
Não há commit depois de `d6a94be`. O CI passou. O diff de `b025a19`, `d19b489` e `df9fe9d` não mostrou risco novo.

### Produção (NAVALDB), de 24/12 13:36 a 25/12 13:35 UTC
- **Advisors:** iguais a ontem. Proteção contra senhas vazadas desligada, `btree_gist` no `public`, funções `SECURITY DEFINER` executáveis (5 por anônimos e 21 por logados), `billing_events` sem policy, 17 chaves estrangeiras sem índice, entre outros.
- **Erros:**
  - API sem 4xx ou 5xx.
  - Auth: um 500 em `/token` (timeout) na conta demo às 12:26:29, com refresh 200 no mesmo segundo. Sem impacto.
  - Postgres: um 42P01 vindo das ferramentas, não do app.
- **Uso das funções novas:**

| Função | Uso |
|---|---|
| Pagamentos com chave de idempotência | 3 lançamentos com chave própria, todos 201 |
| Desempate por `id` na paginação | Funcionando |
| Despesas com `idempotency_key` | Nenhuma criada |
| "Carregar mais" | Ainda não usado |
| Bloqueio | 1 criado (201), sem conflito |
| Agendamentos | 2 criados (201) |

### Pendências
- O `docs/deploy.md` estava desatualizado. **Corrigido em `b60651a`.**
- As demais pendências continuam abertas e dependem do dono.

---

## Relatório do Pesquisador

**Verificações**
- Backend: 672 testes ok.
- Frontend: lint ok, 527 testes ok, build ok.
- `npm audit`: sem vulnerabilidades.

| # | Severidade | Onde | Problema | Situação |
|---|---|---|---|---|
| 1 | MEDIUM | `serviceService.js:74`, `getPublicBookingData` | Serviço com agendamento não pode ser excluído nem ocultado, e o público continua vendo serviços descontinuados. | Decisão do dono (migration `services.active`). |
| 2 | MEDIUM (produto) | `schedulingService.js:24/:158`, `calendarEvent.js:71-72` | Fora de UTC-3, o lembrete do cliente sai 1 a 2 h adiantado e os horários do dia somem cedo. | Decisão do dono (fuso por barbearia). |
| 3 | LOW | `customersApi.js`, `Customers/index.jsx` | A lista de clientes parava em 500 sem avisar. | Corrigido (`3b1b1ad`). |
| 4 | LOW | `serviceValidation.js`, `serviceService.js` | Nome e descrição sem limite; um nome com mais de 120 caracteres virava 500. | Corrigido (`32d1301`). O `cause` não foi passado de propósito: um teste existente exige não vazar o erro do banco. |
| 5 | LOW | `account_export` (`202612170001`) | A exportação não traz os aceites legais nem o plano. | Pendente (migration nova). |

### Externo
- **Asaas:** só a mudança de NFS-e, que não se aplica ao NAVAL.
- **Supabase:** sem mudança com impacto.
- **Resend:** não conferido.

---

## Relatório do Desenvolvedor

### Corrigido
- **`32d1301` fix: limit service name to 120 and description to 500 characters**
  - A API responde 400 com uma mensagem em português.
  - O formulário tem `maxLength`.
  - Testes: `serviceValidation.test.js` e `Services.test.jsx`.
- **`3b1b1ad` fix(frontend): page through the whole customer list**
  - O cabeçalho mostra o total real e o `LoadMore` busca o resto.
  - Clientes repetidos são descartados, e uma página pedida antes de uma busca ou filtro novo é ignorada.
  - Testes: `customersApi.test.js` (novo) e `Customers.test.jsx`.
- **`b60651a` docs: point deploy migration step to verify_migrations.sql**

### Verificação
- Backend: 674 testes ok.
- Frontend: lint ok, 532 testes ok, build ok.
- RLS: não se aplica.

### Pulado
- Itens 1, 2 e 5 do Pesquisador: precisam de decisão ou de migration, ver o resumo.
- Pendências do Leitor: dependem do dono.
