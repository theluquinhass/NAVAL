# Manutenção diária — 2026-12-10

## Resumo
- **Status: 🟡 corrigido, revisar a branch.**
  - O `master` está saudável: backend com 487 testes ok; frontend com lint ok, 374 testes ok e build ok; 0 vulnerabilidades no `npm audit`.
  - Na branch, o backend passa em 493 testes.
- **Branch:** `manutencao/2026-12-10`, na worktree `../NAVAL-manutencao-2026-12-10`. São 2 commits locais, sem push:
  - `15afa48` fix(auth): quando o Supabase Auth cai, a API responde 503 em vez de 401. Antes, uma instabilidade deslogava os usuários.
  - `7cfadf4` fix(trial-reminder): o aviso de fim do teste grátis não sai mais em duplicidade (chave de idempotência no Resend).
- **Precisa de você:**
  1. Confirmar no Supabase remoto se as migrations `202612080001`, `202612080002` e `202612080003` foram aplicadas. Para os agentes conseguirem checar sozinhos, adicione o `project_ref` no `.mcp.json`.
  2. `account_delete()`: decidir se o sistema cancela a assinatura no Asaas antes de apagar a conta ou se bloqueia a exclusão para quem tem assinatura ativa.
  3. `legal_acceptances`: o usuário consegue gravar `ip` e `user_agent` falsos. Decidir o novo desenho do registro de aceite.
  4. Preços duplicados entre frontend e backend: escolher como testar que eles batem.
- **Atenção externa:** o Asaas passou a oferecer Pix Automático em assinaturas criadas via API, o que pode trazer webhooks novos. Além disso, tabelas novas no Supabase agora precisam de `grant` explícito.

---

## Leitura (naval-leitor)

### O que mudou
- `72cc3c4` feat(landing): a seção de preços virou três cards de plano. Os preços vêm de `PLANS` em `utils/billing.js`, e o teste confere 35, 175 e 315.
- `f2b844e` chore: entram os agentes de manutenção e o `/manutencao`.

### Sinais de risco
- `Pricing.jsx`: um `aria-label` no link substitui o texto visível "Testar grátis". É só um detalhe de acessibilidade (confiança baixa).

### Produção (Supabase)
- Não foi verificado, porque falta o `project_ref`.
- As migrations `202612080001`, `202612080002` e `202612080003` ainda precisam ser confirmadas no remoto.

### Pendências reconferidas no código
- Aviso de fim do teste grátis em duplicidade: estava aberto. **Corrigido na branch** (`7cfadf4`).
- `legal_acceptances` com `ip` e `user_agent` graváveis pelo cliente (`202612040004:25`): **continua aberto**.
- `account_delete()` executável direto, sem cancelar no Asaas (`202612050002:201`): **continua aberto**.
- Preços duplicados entre frontend e backend, sem teste comparando: **continua aberto**.

---

## Pesquisa (naval-pesquisador)

### Verificações
- backend: 487 testes ok.
- frontend: lint ok, 374 testes ok, build ok (chunk de 752 kB).
- Dependências: 0 vulnerabilidades. `vite` tem um patch (8.4.2) e `jsdom` tem um major, que é só de desenvolvimento.
- Commit `72cc3c4`: os preços batem, as regras de acessibilidade do lint passam e o teste passa.

### Achados
| # | Sev. | Onde | Problema | Resultado |
|---|---|---|---|---|
| 1 | MEDIUM | `authMiddleware.js:41-45` e `api.js:43-45` | Uma falha de rede ou um 5xx do Supabase Auth vira 401, e o frontend então desloga o usuário | **Corrigido** (`15afa48`) |
| 2 | LOW | `authMiddleware.js:50` | O 503 é devolvido sem registrar o erro no log | **Corrigido** (`15afa48`) |
| 3 | LOW | `SaleForm.jsx:34` e `Movements/index.jsx:30` | O total exibido é calculado em ponto flutuante, não em centavos | Pulado: afeta só a exibição e o backend recalcula |
| 4 | LOW | `accessLog.js:60` | O erro do `mkdir` é engolido | Descartado em 09/12 |

### Verificado sem achados
- O agendamento público está correto: honeypot, exigência de DDD, horizonte de 90 dias em Fortaleza e o caso 23P01 → `SLOT_TAKEN`.
- O `authCache` está correto: chave em SHA-256, TTL limitado e teto de 500 entradas.
- Todo dinheiro no backend é calculado em centavos.
- `supabaseAdmin` só é importado nos 3 módulos permitidos.

### Externo
- **Asaas, novo formato de ID de cobrança (`pay_1_…`):** sem impacto. Nada no código valida o formato. ([changelog](https://docs.asaas.com/changelog/alteração-no-formato-dos-identificadores-de-cobranças))
- **Asaas, Pix Automático em assinaturas via API (desde 29/10):** acompanhar os eventos que chegam em `billing_events`. ([changelog](https://docs.asaas.com/changelog/oferta-automática-de-pix-automático-em-assinaturas-via-api))
- **Supabase, Data API não expõe mais tabelas novas em `public` por padrão (desde 30/10):** migrations futuras precisam de `grant` explícito.
- **supabase-js** (Node 20 e TypeScript 5) e **Resend**: sem impacto.

---

## Desenvolvimento (naval-desenvolvedor)

- **Branch:** `manutencao/2026-12-10`, na worktree `../NAVAL-manutencao-2026-12-10`. São 8 arquivos, com 115 linhas adicionadas e 5 removidas.

### Correções
- `15afa48` fix(auth): a nova função `isAuthOutage` identifica as quedas do Supabase Auth.
  - Falha de rede, tempo esgotado ou erro 5xx resulta em 503 `AUTH_UNAVAILABLE`. Um erro 4xx continua dando 401.
  - O erro passa a ser registrado em `authMiddleware.js` e em `adminAuthMiddleware.js`.
  - Testes: `authCache.test.js` e `admin.test.js`.
- `7cfadf4` fix(trial-reminder): o `sendEmail` passou a aceitar `idempotencyKey`, enviada no header `Idempotency-Key`. O id do aviso é usado como chave.
  - Testes: `resendClient.test.js` (novo) e `trialReminder.test.js`.

### Verificação
- backend: 493 testes ok. Rodou com os valores de exemplo do CI para `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`, porque a worktree não tem `.env`.
- frontend: lint ok, 374 testes ok, build ok.
- RLS: não se aplica.

### Pulado (precisa de decisão humana)
- `legal_acceptances`: revogar a permissão de insert quebraria o `legalService`, e gravar por RPC não captura o IP real do usuário. É uma questão de desenho.
- `account_delete()`: é decisão de produto e mexe em cobrança.
- Teste de paridade de preços: frontend e backend são projetos npm separados, então é preciso decidir onde o teste fica.
- Totais em ponto flutuante na tela: severidade LOW, fica para depois.

### Para colocar em produção
```
git -C ../NAVAL-manutencao-2026-12-10 log --oneline master..   # revisar
# se aprovar: merge no master, push e deploy (docs/deploy.md)
```
