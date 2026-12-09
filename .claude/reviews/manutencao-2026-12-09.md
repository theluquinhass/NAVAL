# Manutenção diária — 2026-12-09

## Resumo
- **Status: 🟢 tudo ok**: backend com 487 testes ok; frontend com lint ok, 374 testes ok e build ok; 0 vulnerabilidades no `npm audit`.
- **Branch criada:** nenhuma. O Desenvolvedor conferiu os achados e nenhum é bug comprovado.
- **Precisa de você:**
  1. Conferir se as migrations `202612080001`, `202612080002` e `202612080003` já estão aplicadas no Supabase remoto. O código novo de planos depende delas. O Leitor não conseguiu checar porque o `.mcp.json` não tem `project_ref`.
  2. Decisões de produto pendentes:
     - Pix durante o teste grátis dá +7 dias.
     - Os preços estão duplicados entre o frontend e o backend.
     - A troca de plano ainda não foi testada no Asaas real.
     - O aviso de fim do teste grátis pode repetir.
  3. Opcional: fazer code-splitting do bundle de 752 kB e atualizar o vite para 8.4.2 (patch).

---

## Leitura (naval-leitor)

### O que mudou (5 commits em 08/12, todos de billing e planos)
- `b21367e` fix(billing): evita cobrança dupla e passa a tratar estornos, chargebacks e cancelamentos feitos no Asaas.
- `9c69150` fix(billing): o e-mail do dono agora fica no `authCache` e a tela mostra a próxima cobrança Pix.
- `3d4da33` fix: rate limit em `/billing/plan`, e-mail de contrato e migration `202612080003`, que faz o teste grátis durar 30 dias exatos.
- `923d548` feat: planos semestral e anual, migration `202612080002` e `POST /billing/plan`.
- `679d2b1` feat(admin): dias grátis no lugar do teste do admin.

### Sinais de risco
- `apps/backend/src/config/legal.js:9`: a versão dos termos é `2026-12-09`. **Descartado pelo Desenvolvedor**: a cópia `terms-2026-12-09.md` existe no manifest.
- `billingService.js`, `startCheckout`: se a listagem de cobranças no Asaas falhar, o checkout para. É escolha de projeto (melhor parar do que cobrar em dobro). Confiança baixa.
- `billingService.js`, `lateWithAccess`: não há teste de falha parcial depois do delete. Confiança baixa.
- `billingRules.js`, `reversedPaymentPatch`: estorno de cobrança antiga é ignorado de propósito.

### Produção (Supabase)
- Não foi verificado, porque o MCP está sem `project_ref`.

### Pendências de ontem
- Os itens HIGH 1, MEDIUM 2 a 4 e LOW 5, 6 e 8 de `billing-review-2026-12-08.md` foram resolvidos em `b21367e`.
- Continuam abertos:
  - LOW 7 (Pix no teste grátis), que é decisão de produto.
  - Preços duplicados entre frontend e backend.
  - Troca de plano não testada no Asaas real.
  - Aviso de fim do teste grátis que pode repetir.

---

## Pesquisa (naval-pesquisador)

### Verificações
- backend: 487 testes ok.
- frontend: lint ok, 374 testes ok e build ok, com aviso de chunk de 752 kB.
- Dependências: 0 vulnerabilidades; `vite` 8.4.1 → 8.4.2 (patch).

### Achados
| # | Sev. | Onde | Problema | Resultado |
|---|---|---|---|---|
| 1 | LOW | bundle do frontend | 752 kB sem code-splitting | Pulado: é melhoria de desempenho de tamanho médio |
| 2 | LOW | `BusinessPanel.jsx:61` | `refreshProfile().catch(() => {})` | Pulado: o perfil já é atualizado pela resposta do servidor |
| 3 | LOW | `accessLog.js:60` | `mkdir(...).catch(() => {})` | Descartado: a falha aparece no `append` seguinte e é registrada |
| — | — | `202611250002_customers.sql` | 2 `create table` contra 1 RLS na contagem por grep | Descartado: há só uma tabela (o outro match é um comentário) e ela tem RLS e policies |

### Externo
- Os changelogs do Asaas, do Supabase JS e do Resend não foram pesquisados nesta rodada.

---

## Desenvolvimento (naval-desenvolvedor)
- **Nada a corrigir hoje.** Nenhuma worktree, branch ou commit foi criado.
- Todos os achados foram conferidos no código e descartados ou pulados com justificativa (ver acima).
