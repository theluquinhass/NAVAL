# Manutenção diária — 2026-12-13

## Resumo
- **Status: 🟡 corrigido, revisar branch.** Nada quebrado: backend 494 testes, frontend 374 testes, lint e build ok.
- **Branch:** `manutencao/2026-12-13` (worktree `../NAVAL-manutencao-2026-12-13`), 1 commit: `67af859` — o log de acesso (Marco Civil) agora mostra a causa real quando não consegue criar a pasta de registros, em vez de um erro de escrita enganoso. Teste de regressão em `apps/backend/test/accessLog.test.js`.
- **Precisa de decisão humana:**
  - revisar e fazer merge/deploy da branch;
  - Pix durante o teste grátis dar +7 dias de tolerância (decisão de produto, mantido de propósito em `b21367e`);
  - code-splitting do bundle de 752 kB (mudança média no roteamento);
  - `jsdom` 26 → 31 (major) e atualizações menores (vite, eslint, Playwright);
  - testes reais no Asaas (Pix de R$ 175 e troca de plano);
  - Supabase de produção (advisors e logs) sem leitura hoje: os agentes não tinham o `project_id`.
- **Observação:** as migrations `202612080001` a `003` já foram confirmadas no banco de produção em 2026-12-08; a pendência "conferir no remoto" pode ser fechada.

---

## Relatório do Leitor

### O que mudou
- Nenhum commit nas últimas 26 horas. Os 5 últimos são de 10 e 11/12: `a11bead` e `f6b076c` (só testes), `13b161c` (merge da manutenção de 11/12), `a368194` e `e82a617` (só relatórios).

### Sinais de risco no que mudou
- Nenhum no código de produção.
- Riscos herdados de ontem, sem verificação: `isAuthOutage` com `AuthUnknownError` sem status (baixa); 409 do Resend com chave de idempotência repetida (baixa); chave de idempotência do Resend vale 24 h, então o aviso de fim do teste pode repetir se `recordEvent` falhar por mais de um dia (média).

### Produção (Supabase)
- Não verificado (advisors, logs, migrations remotas): faltou o `project_id`.

### Working tree
- Só `.mcp.json` não rastreado.

### Pendências de ontem
- Migrations `202612080001`–`003` no remoto (confirmadas em 08/12, ver resumo); advisors/logs do Supabase; Pix no teste +7 dias; preços duplicados (valores batem); troca de plano no Asaas real; idempotência do Resend; branch `manutencao/2026-12-10` já mergeada; opcionais (bundle, vite, Playwright, jsdom).

---

## Relatório do Pesquisador

### Verificações
- backend test: ok (493); frontend lint: ok; frontend test: ok (374); build: ok com aviso de chunk de 752,88 kB (gzip 215,30 kB). Sem e2e e RLS.

### Achados
| # | Severidade | Onde | Problema | Correção sugerida |
|---|---|---|---|---|
| 1 | LOW | `apps/frontend` (bundle) | Bundle principal de 752 kB sem code-splitting | `React.lazy` nas páginas do painel e admin |
| 2 | LOW | `apps/backend/src/middlewares/accessLog.js:60` | `mkdir(...).catch(() => {})` engolia o erro | Registrar uma vez (corrigido em `67af859`) |
| 3 | LOW | `apps/frontend/src/pages/Dashboard/index.jsx:129` | `new Date()` local só para comparar instantes | Nenhuma ação |

Sem problemas: `supabaseAdmin` só nos 3 módulos permitidos; preços iguais; RLS em todas as tabelas; sem `.only`/TODO; `npm audit` sem high/critical; `npm outdated` só menores, mais `jsdom` 26 → 31.

### Externo
- Asaas: nada novo em dezembro que afete o NAVAL (https://docs.asaas.com/changelog).

---

## Relatório do Desenvolvedor

Branch: `manutencao/2026-12-13` (worktree `../NAVAL-manutencao-2026-12-13`)

### Corrigido
- `67af859` fix: log access log directory creation failure instead of swallowing it — quando a pasta dos registros de acesso não podia ser criada, o log mostrava só um erro de escrita (`ENOTDIR ... access-AAAA-MM-DD.jsonl`) com a causa errada. Agora aparece uma vez "falha ao criar o diretório de registros de acesso: <causa>". As requisições seguem normais. Teste novo em `apps/backend/test/accessLog.test.js` (falhava antes, passa depois).

### Verificação
- backend 494 testes ok; frontend lint ok, 374 testes ok, build ok; RLS não aplicável.

### Pulado
- Bundle sem code-splitting (mudança média); `new Date()` (não é bug); 409 do Resend (sem evidência; a mesma chave devolve a resposta original); `isAuthOutage` (sem evidência; o `catch` já responde 503); limite de 24 h da idempotência (raro, pede decisão); Pix +7 dias (produto); `jsdom` major; atualizações menores; Supabase de produção (sem acesso).

### Para colocar em produção
```
git -C ../NAVAL-manutencao-2026-12-13 log --oneline master..   # revisar
# se aprovar: merge no master, push e deploy
```
