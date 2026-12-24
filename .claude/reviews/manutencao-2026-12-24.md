# Manutenção diária — 2026-12-24

## Resumo
- **Status:** 🟡 corrigido, revisar a branch.
- **Branch:** `manutencao/2026-12-24` (worktree `../NAVAL-manutencao-2026-12-24`). São 3 ajustes nas mudanças de ontem, cada um em seu commit:
  - `b025a19`: se o dono corrige só a data, a observação, o motivo ou a forma de pagamento da despesa e reenvia, o servidor agora avisa (409) em vez de descartar a correção sem aviso.
  - `d19b489`: "Carregar mais" deixa de pular ou repetir itens com a mesma data.
  - `df9fe9d`: "Carregar mais" fica desativado enquanto a lista recarrega.
  - Verificação: backend com 672 testes ok; frontend com lint ok, 527 testes ok e build ok.
- **Produção:** `e84514f`, sem erros. A migration `202612240001` foi aplicada antes do restart do backend. As funções novas ainda não foram usadas.
- **Decisões suas:**
  1. **Reenvio com valor corrigido.** Hoje, corrigir o valor depois de uma falha cria um registro novo, como você decidiu ontem. O risco é este: se o primeiro envio chegou a ser salvo e só a resposta se perdeu, ficam dois lançamentos. A alternativa é manter a chave e o servidor avisar com 409. Manter a regra ou trocar?
  2. **Pix Automático em assinaturas antigas.** O desligamento só vale para as assinaturas novas. As assinaturas Pix criadas entre 29/10 e hoje podem ter a oferta. Vale conferir no painel do Asaas.
  3. Continuam pendentes: chave `sb_secret_` do Supabase, backup ou plano Pro, proteção contra senhas vazadas e `docs/deploy.md` sem a migration nova.

---

## Relatório do Leitor

### O que mudou
Desde o relatório da 2ª rodada de ontem entraram:
- `e3b6a6f`: conflito de bloqueio com cliente, dia e hora;
- `544eb85`: 409 `IDEMPOTENCY_KEY_REUSED` e despesas idempotentes;
- `8279de4`: `useIdempotencyKey`;
- `3096929`: "Carregar mais";
- `9dbea8a`: Pix Automático com `DISABLED`;
- `55ab549`, `f6ad983` e `e84514f`: documentação, merge e relatório.

O CI passou.

### Sinais de risco (leitura do código, sem reprodução)
- **Campos que não eram comparados:** data e nota (e, na despesa, forma de pagamento) não entravam na comparação da chave de idempotência. A correção podia sumir sem aviso. **Corrigido em `b025a19`.**
- **Valor corrigido depois de uma falha:** a chave é trocada e é criado um segundo registro. É decisão do dono; ver o resumo.
- **Paginação por `offset` sem desempate:** **corrigido em `d19b489`.**

### Produção (Supabase)
- **Migration:** a `202612240001` foi executada pelo SQL Editor às 13:18:42 UTC. O backend reiniciou por volta de 13:20 UTC, ou seja, depois da migration, na ordem certa.
- **Erros:** nenhum erro do app depois do deploy.
- **Uso das funções novas:** nenhum ainda. Não houve conflito de bloqueio, "Carregar mais" nem lançamento financeiro desde o deploy.
- **Pix Automático:** não dá para verificar pelo Supabase, porque as chamadas ao Asaas ficam no Express.
- **Advisors:** iguais a ontem. A proteção contra senhas vazadas continua desligada; há funções `SECURITY DEFINER` executáveis, `btree_gist` no `public`, 17 chaves estrangeiras sem índice, entre outros.

---

## Relatório do Pesquisador

**Verificações**
- Backend: 670 testes ok.
- Frontend: lint ok, 524 testes ok, build ok.
- `npm audit`: sem vulnerabilidades. Só patches e minors pendentes (`supabase-js`/`auth-js` 2.121.0, `axios` 1.23.0, `vite` 8.4.6, `react-router-dom` 7.18.8).

| # | Severidade | Onde | Problema | Situação |
|---|---|---|---|---|
| 1 | MEDIUM | `useIdempotencyKey.js:25-27` | Corrigir o valor depois de um envio salvo cuja resposta se perdeu cria dois registros. | Decisão do dono; não alterado. |
| 2 | MEDIUM | `financeService.js` (`identity`) | Data, observação, motivo e forma de pagamento eram descartados sem aviso. | Corrigido (`b025a19`). |
| 3 | LOW | `financeService.js:145/:193`, `productService.js:140` | A paginação podia pular linhas em empates. | Corrigido (`d19b489`). |
| 4 | LOW | `Finance/index.jsx`, `Movements/index.jsx` | "Carregar mais" durante uma recarga podia deixar um buraco na lista. | Corrigido (`df9fe9d`). |
| 5 | LOW | `docs/deploy.md:128-129` | A lista de migrations pendentes não cita a `202612240001`. | Pendente. |

### Externo
- **Asaas:**
  - O `DISABLED` só vale para assinaturas novas. Conferir no painel as assinaturas Pix criadas entre 29/10 e o deploy.
  - Os webhooks novos de bloqueio cautelar em Pix não afetam o NAVAL.
- **Supabase:** sem mudança de dezembro com impacto.

---

## Relatório do Desenvolvedor

### Corrigido
- **`b025a19` fix: refuse a reused finance idempotency key when date, note or method differ**
  - O servidor passou a comparar também a data, a observação, o motivo e a forma de pagamento da despesa.
  - As datas são comparadas pelo instante, então a mesma hora escrita em outro fuso não é recusada.
  - Se esses campos diferem, a resposta é 409. Na tela aparece a mensagem do servidor e a chave continua a mesma, sem criar duplicata.
- **`d19b489` fix: break pagination ties by id in payments, expenses and stock movements**
  - Desempate pelo `id` na ordenação das três listas.
- **`df9fe9d` fix(frontend): hold "Carregar mais" while finance and stock lists reload**
  - O botão fica desativado enquanto a lista recarrega em segundo plano.

Os testes novos falharam antes de cada correção e passaram depois dela.

### Verificação
- Backend: 672 testes ok.
- Frontend: lint ok, 527 testes ok, build ok.
- RLS: não se aplica, nenhuma migration nova.

### Pulado
- **Item 1 do Pesquisador:** é decisão do dono.
- **Item 5 do Pesquisador** (só documentação): fica para a próxima rodada.
- **Assinaturas Pix antigas no Asaas:** a conferência é manual, no painel.
