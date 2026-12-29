# Manutenção diária — 2026-12-29

## Resumo
- **Status:** 🟡 3 correções pequenas, revisar a branch. Nada quebrado e nenhum achado CRITICAL ou HIGH.
- **Branch:** `manutencao/2026-12-29` (worktree `../NAVAL-manutencao-2026-12-29`), sem migration e sem push:
  - `39ac17a`: o histórico do cliente ganha "Tentar novamente", e o erro antigo some depois que ele recarrega.
  - `8c66289`: a venda de produto soma em centavos e mostra "Total estimado" (só exibição).
  - `f6bd60b`: atualiza o `nodemon` e tira 2 alertas moderados. Só afeta o desenvolvimento.
  - Verificação: backend 692 testes ok; frontend lint, 582 testes e build ok; Playwright 40 ok.
- **Produção:** `5bd0fb2`, sem 5xx na API. As duas migrations de 28/12 estão aplicadas.
- **Precisa de você:**
  1. **Asaas:** o Pix e os webhooks de Pix falharam em 29/12 (resolvido às 12:53). Confira no painel se a fila de webhooks está ativa e sem eventos parados.
  2. **`f6bd60b`:** os pacotes novos saíram há 1 ou 2 dias. Dá para esperar alguns dias e publicar só os outros dois commits.
  3. **Fuso por barbearia:** o horário sai errado em AM, MT, MS, RO, RR e AC. Decidir antes do primeiro cliente nesses estados.
  4. **Continuam pendentes:** 409 na venda (migration), senhas vazadas (painel do Supabase), actions do CI em `@v4`, e os itens antigos não reconferidos hoje.

---

# Relatório do Leitor

## Leitura — 2026-12-29

### O que mudou
Commits das últimas 26 h (`master` em `5bd0fb2`, igual a `origin/master`). Li o diff do código e das migrations. Não li os testes nem os textos legais e de compliance.

- `5bd0fb2`: links de indicação no painel admin. Um trigger atribui o cadastro, o webhook do Asaas guarda os pagamentos e a política de privacidade passa para a versão `2026-12-28`, com novo aceite (`referralStore.js`, `billingService.js`, `utils/referral.js`, migration `202612280002`).
- `6e51290`: chave de idempotência nas movimentações de estoque. O reenvio não duplica estoque nem despesa, e a mesma chave com outros dados responde 409 (`productService.js`, `Products/Movements/index.jsx`, migration `202612280001`).
- `d1271f3`: exportar dados e excluir a conta sem aceitar os termos (`LegalGate.jsx`).
- `6fed4b8`: botão "Sair da conta" na tela de aceite (`LegalGate.jsx`).
- `b7c6927`: planilhas com horário de Fortaleza, status em português e nome do serviço (`utils/dataExport.js`).
- `3545853`, `ee018e5`, `af559b8` (merge `6febd8a`): serviços por nome, duração até 24 h e Início recarregando com agendamento novo.
- `4eda1c1`: relatório de manutenção de 28/12.

**Working tree:** só `/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL/.mcp.json` não rastreado. É a configuração do MCP do Supabase em modo somente leitura, sem segredo.

### Sinais de risco no que mudou
Nenhum grave. Os três primeiros só afetam os totais de indicação do painel admin.

- `supabase/migrations/202612280002_referral_links.sql`, `referral_record_payment`: um `PAYMENT_CONFIRMED` ou `PAYMENT_RECEIVED` atrasado ou reenviado, depois de um estorno, limpa `reversed_at` e o valor volta ao total. A regra "o último evento vence" é intencional, mas supõe entrega em ordem (confiança: média no mecanismo, baixa na ocorrência).
- `apps/backend/src/services/billingRules.js:18`: `REVERSED_EVENTS` não inclui estorno parcial. Se o Asaas mandar um evento próprio para isso, o total continua com o valor cheio (confiança: baixa; não conferi a documentação do Asaas).
- `apps/backend/src/services/billingService.js:930` (`trackReferralPayment`): se a gravação falhar, o erro só vai para o log e o evento é marcado como processado, então aquele pagamento não entra mais no total. É proposital, para não derrubar a cobrança (confiança: alta).
- `supabase/migrations/202612280001_stock_movement_idempotency.sql`: não vi problema. A assinatura antiga é removida e o novo parâmetro é opcional.

### Produção (Supabase)
Janela: 28/12 21:30 a 29/12 21:30 UTC.

**Advisors**
- [Proteção contra senhas vazadas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) continua desligada.
- [RLS sem policy](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) em `referral_links`, `referral_signups`, `referral_payments` e `billing_events`. É esperado, pois só o backend admin acessa.
- [Funções SECURITY DEFINER](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable) (5 para `anon`, 21 para `authenticated`) e [`btree_gist` no schema public](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public). Nenhuma das funções novas de indicação aparece nas listas.
- Performance, sem nada urgente:
  - [17 chaves estrangeiras sem índice](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys)
  - [3 policies de `barbershops` reavaliando `auth.*` por linha](https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan)
  - [5 índices sem uso](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index)
  - [policies duplicadas em `barbershop_working_hours`](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies)

**Logs**
- API: nenhum 5xx.
- Cadastro e login (28/12 22:13 UTC): um 429 em `/auth/v1/signup` e dois 400 "Email not confirmed", seguidos da verificação do e-mail. Parece um único cadastro.
- Sondagem em 29/12 17:24 UTC: um cliente dos EUA, usando uma `apikey`, tentou `app_settings`, `api_keys`, `settings`, `config`, a raiz do REST e `/storage/v1/bucket`. Deu 404 nas quatro tabelas, 401 na raiz e 200 na lista de buckets (não vi o conteúdo da resposta). Parece varredura automática; não vi dado de cliente exposto.
- Postgres: um "Connection reset by peer" (nível LOG) às 07:27 UTC.
- Uso: 7 inserções em `appointments`, 2 pagamentos e 1 link de indicação criado.
- Não verificado: logs do backend Express, que estas ferramentas não alcançam.

**Migrations locais não aplicadas:** nenhuma entre as duas novas.
- `list_migrations` remoto volta vazio, então não há histórico para comparar.
- `202612280002`: o SQL aparece executado no log do Postgres em 28/12 22:38 UTC, e as tabelas existem.
- `202612280001`: a função com `p_idempotency_key` aparece nos advisors.
- As anteriores não foram reconferidas uma a uma.
- O backend com as indicações parece publicado: há chamadas a `referral_links_summary` a partir de 22:41 UTC.

### Pendências de ontem
- Planilha de agendamentos e botão "Sair" (`dataExport.js`, `LegalGate.jsx`) — ainda aberto? não (`b7c6927`, `6fed4b8`).
- Exportar ou excluir a conta sem aceitar os termos — ainda aberto? não (`d1271f3`).
- Entrada de estoque sem proteção contra repetição — ainda aberto? não (`6e51290`, migration aplicada).
- 409 na venda quando só a data ou a observação mudam (migration) — ainda aberto? sim.
- Senhas vazadas — ainda aberto? sim.
- Histórico do cliente sem "tentar novamente" (`apps/frontend/src/pages/Dashboard/Customers/index.jsx:419`) — ainda aberto? sim.
- CI com `actions/checkout@v4` e `actions/setup-node@v4` — ainda aberto? sim.
- Desativar serviço, fuso por barbearia, exportação LGPD, regra de reenvio, Pix Automático nas assinaturas antigas, chave `sb_secret_` e backup ou plano Pro — não verificado hoje; nenhum commit do período parece tratar deles.

Nenhum teste foi executado nesta leitura.

---

# Relatório do Pesquisador

## Pesquisa — 2026-12-29

Não achei nada CRITICAL ou HIGH na amostra. O item de hoje para conferir é a instabilidade de Pix no Asaas (ver "Externo").

### Verificações
- **backend test:** ok (692 testes, 0 falhas).
- **frontend lint/test/build:** ok (lint limpo, 580 testes em 84 arquivos, build concluído, gravado fora do repositório).
- **npm audit (produção):** 0 vulnerabilidades nos dois apps.
- **npm outdated:** só patches e minors, sem major.
  - Backend: `@supabase/supabase-js` 2.121.0 e `nodemon` 3.1.15.
  - Frontend: `vite` 8.4.6, `axios` 1.23.0, `@supabase/auth-js` 2.121.0, `react-router-dom` 7.18.8, `@vitejs/plugin-react` 6.4.0, `@playwright/test` 1.66.1 e `globals` 17.15.1.
- **RLS e Playwright:** não rodei localmente. O CI do último commit (`5bd0fb2`) passou, e o workflow inclui os dois.

### Achados priorizados
| # | Severidade | Onde | Problema | Evidência | Correção sugerida | Esforço |
|---|---|---|---|---|---|---|
| 1 | MEDIUM (já conhecido: "fuso por barbearia") | `apps/backend/src/services/schedulingService.js:16-21` e `:134`; `apps/frontend/src/pages/Booking/index.jsx:28`; `apps/frontend/src/utils/calendarEvent.js` | Barbearia fora do fuso UTC-3 (AM, MT, MS, RO, RR, AC) tem o horário deslocado. Em Manaus, quem escolhe "14:00" recebe o evento de calendário às 13:00 locais. Horários do mesmo dia somem cerca de 1h antes da hora (2h no Acre). | O código monta o horário com `-03:00` fixo, e o `.ics` e o link do Google gravam o instante em UTC. Conclusão por leitura do código, sem reprodução. Não verifiquei se há barbearia nesses estados. | Fuso por barbearia, que é decisão sua. O produto é vendido no país todo, então convém decidir antes do primeiro cliente nesses estados. | G |
| 2 | LOW (novo) | `apps/frontend/src/pages/Dashboard/Products/Finance/SaleForm.jsx:34-38` e `:166` | O total da venda é somado em ponto flutuante, fora da regra de `moneyToCents`. O rótulo diz "Total calculado no servidor", mas o valor exibido é calculado no navegador. | `sum + Number(product.price) * quantity` | Somar em centavos e mudar o rótulo para "Total estimado". Só afeta a exibição, pois o servidor recalcula. | P |
| 3 | LOW (já conhecido) | `.github/workflows/ci.yml` | `actions/checkout@v4` e `actions/setup-node@v4` usam Node 20. | O arquivo continua em `@v4`. | Atualizar as duas actions. | P |

**Conferido sem achado:**
- `supabaseAdmin.js` só é importado pelos quatro módulos permitidos.
- Todas as tabelas criadas nas migrations têm RLS habilitado.
- Os preços do frontend e do backend são iguais (35, 175, 315).
- Não há `TODO`, `FIXME` nem `.only`. Os três `console.log` de `server.js` são mensagens operacionais intencionais.
- No webhook e na conciliação de cobrança, a amostra não mostrou bug novo.

### Externo
- **Asaas, incidente de Pix:** em 29/12 o Pix ficou indisponível e os webhooks de Pix atrasaram. A página marca como resolvido às 12:53. Em 28/12 houve também instabilidade residual em webhooks Pix no Sandbox ([status](https://status.asaas.com/)).
  - **Ação:** olhar no painel do Asaas se a fila de webhooks está ativa, sem pausa nem eventos parados.
  - **Proteção que já existe:** a conciliação em `getBilling` recupera um pagamento perdido, mas só quando o dono abre a cobrança.
- **Asaas, bloqueio cautelar de Pix** (pendência de ontem): sem impacto. Os eventos novos são `PIX_CREDIT_*`, e pagamentos ligados a cobranças continuam com os eventos atuais ([changelog](https://docs.asaas.com/changelog/novos-webhooks-de-análise-de-risco-bloqueio-cautelar-para-créditos-pix.md)).
- **Asaas, Pix Automático** (desde 29/10): as assinaturas novas já enviam `DISABLED` ([changelog](https://docs.asaas.com/changelog/oferta-automática-de-pix-automático-em-assinaturas-via-api.md)).
- **Supabase, grants de tabelas novas** (valendo desde 30/10): tabelas existentes mantêm o acesso. Migrations novas precisam de `grant` explícito, e as atuais já fazem isso ([aviso](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)).
- **Supabase e Resend, demais mudanças:** não encontrei nada com impacto concreto ([changelog Supabase](https://supabase.com/changelog), [changelog Resend](https://resend.com/changelog.md)). Do changelog do Supabase, li os primeiros 100 mil de cerca de 115 mil caracteres.

Nenhum arquivo do projeto foi alterado.

---

# Relatório do Desenvolvedor

## Desenvolvimento — 2026-12-29
Branch: `manutencao/2026-12-29` (worktree: `/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL-manutencao-2026-12-29`)

Não havia nada CRITICAL ou HIGH. Corrigi três itens pequenos, sem migration e sem mudar valor cobrado. Nada foi enviado ao GitHub nem publicado.

### Corrigido
- **`39ac17a` fix(frontend): let the owner retry loading the customer history**
  - Quando o histórico do cliente falha, agora aparece "Tentar novamente". Antes, clicar no mesmo cliente não fazia nada.
  - Corrigi também um bug que achei no caminho: o erro antigo continuava na tela mesmo depois de o histórico recarregar com sucesso, por exemplo após editar o cliente.
  - Teste: `apps/frontend/src/pages/Dashboard/Customers/Customers.test.jsx` (2 novos, que falhavam antes da correção).
- **`8c66289` fix(frontend): sum the sale total in cents and label it as an estimate**
  - A venda de produto mostra "Total estimado", porque o texto antigo dizia que o valor vinha do servidor, e não vinha. A soma agora é em centavos.
  - Só muda a exibição; o servidor continua calculando o valor real.
  - Teste: `apps/frontend/src/pages/Dashboard/Products/Finance/SaleForm.test.jsx`. Ele cobre o texto novo e os totais; não encontrei nem reproduzi um total errado causado pela soma antiga.
- **`f6bd60b` chore(deps): update nodemon to clear moderate minimatch advisories**
  - Nada muda para o usuário: elimina 2 alertas moderados do `npm audit` em ferramentas de desenvolvimento do backend. O Pesquisador só auditou as dependências de produção, por isso não apareceram no relatório dele.
  - Só o `package-lock.json` muda: `nodemon` 3.1.15, `minimatch` de 10 para 11 e um pacote indireto novo, `@isaacs/nonrecursive-glob-match`.
  - As versões de `nodemon`, `minimatch` e do pacote novo saíram entre 28 e 29/12. As assinaturas conferem, há registro de proveniência e nenhum dos pacotes atualizados tem script de instalação.
  - Sem teste novo; conferi que o nodemon reinicia ao salvar um arquivo.

### Verificação
- backend: 692 testes ok, `npm audit` com 0 vulnerabilidades
- frontend: lint ok, 582 testes ok, build ok
- Playwright: 40 testes ok
- RLS: não aplicável

### Pulado (precisa de decisão humana)
- **Fuso por barbearia (MEDIUM):** é decisão de produto e mudança grande. Convém decidir antes do primeiro cliente em AM, MT, MS, RO, RR ou AC.
- **409 na venda quando só a data ou a observação mudam:** exige migration e definir se o reenvio deve atualizar a venda ou ser recusado.
- **Actions do CI em `@v4`:** as versões atuais são `checkout` v7 e `setup-node` v7. São três majors de diferença, e só dá para validar com push.
- **Totais de indicação** (evento atrasado após estorno, estorno parcial): sem ocorrência confirmada, e o primeiro caso exige migration.
- **Senhas vazadas:** a proteção é ligada no painel do Supabase.
- **Asaas:** depois do incidente de Pix de hoje, confira no painel se a fila de webhooks está ativa e sem eventos parados.

### Para colocar em produção
```
git -C "/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL-manutencao-2026-12-29" log --oneline master..   # revisar
# se aprovar: merge no master, push e deploy (docs/deploy.md)
```
