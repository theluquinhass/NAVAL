# Manutenção diária — 2026-12-11

## Resumo

- **Status geral:** 🟡 Corrigido. Falta revisar a branch. Só os testes mudaram, o código de produção não.
- **Branch:** `manutencao/2026-12-10` (reaproveitada) tem 2 commits novos à frente do `master`:
  - `a11bead` test: mock supabase clients so tests run without a real .env. O `appointmentsListController.test.js` e o `Agenda.test.jsx` não carregavam sem um `.env`.
  - `f6b076c` test: wait for focus in billing panel card checkout test. Corrige um teste instável no `BillingPanel`.
- **Verificação (sem `.env`):** backend 493/493 ok. Frontend: lint ok, 374 testes ok e build ok. O RLS não se aplica.
- **Precisa de decisão humana:**
  - Conferir se as migrations `202612080001`–`003` estão no Supabase remoto. O MCP do Supabase não respondeu, então advisors e logs também não foram verificados.
  - Decidir se o Pix durante o teste grátis deve mesmo dar +7 dias.
  - Testar a troca de plano no Asaas real.
  - Decidir se atualiza o jsdom de 26 para 31 (versão major).
- **Riscos de baixa confiança, ainda não confirmados:**
  - `isAuthOutage` pode não reconhecer outros erros de rede, como `AuthUnknownError` sem status.
  - O Resend pode responder 409 quando a chave de idempotência se repete.
  - A chave de idempotência do Resend vale só 24 h, então o aviso pode repetir se o `recordEvent` falhar por mais de um dia.
- **Para colocar em produção:** são só testes, então não há deploy. Basta fazer o merge para que o CI e as próximas worktrees passem a usar.

---

## Relatório do Leitor

### O que mudou
Houve 2 commits nas últimas 26 horas, ambos de 10/12. O working tree está limpo.

- `15afa48` fix(auth): devolve 503 `AUTH_UNAVAILABLE` em vez de 401 quando o Supabase Auth está fora do ar. Tokens inválidos (4xx) continuam com 401.
  - Arquivos: `authMiddleware.js` (nova `isAuthOutage`), `adminAuthMiddleware.js` e os testes.
- `7cfadf4` fix(trial-reminder): o id do lembrete vai como `Idempotency-Key` no Resend.
  - Arquivos: `resendClient.js`, `trialReminder.js` e os testes.

### Sinais de risco
- `isAuthOutage` só trata como queda o `AuthRetryableFetchError` ou o `status` igual a 0 ou maior ou igual a 500. Um `AuthUnknownError` sem status ainda cai em 401 e desloga o usuário. (confiança: baixa)
- Com o Auth fora do ar, cada requisição escreve um `console.error`, sem limite de volume. (confiança: baixa)
- O Resend só garante a chave por 24 h. Se o `recordEvent` falhar por mais de 24 h, o e-mail pode sair de novo. (confiança: média)
- Se o Resend responder 409 (chave repetida ou requisição concorrente), não foi verificado se o `sendEmail` trata isso como "já enviado" ou como falha. (confiança: baixa)

### Produção (Supabase)
- Advisors, logs e migrations remotas não foram verificados, porque as ferramentas do Supabase estavam indisponíveis.
- A última migration local é `202612080003_signup_trial_exact_30_days.sql`.

### Pendências de ontem
- Conferir as migrations 202612080001–003 no remoto: aberto.
- Pix durante o teste grátis dá +7 dias: aberto (decisão de produto).
- Preços repetidos entre `utils/billing.js` e `billingRules.PLANS`: aberto. Hoje os valores batem.
- Troca de plano não testada no Asaas real: aberto.
- Aviso de fim do teste grátis que pode repetir: parcialmente tratado pelo `7cfadf4`. Continua o limite de 24 h.
- Opcionais (bundle de 752 kB, vite 8.4.2): abertos.

---

## Relatório do Pesquisador

### Verificações (antes das correções)
- **Backend test:** 491/492. O `appointmentsListController.test.js` quebrava no import com `supabaseUrl is required`, porque a worktree não tem `.env`.
- **Frontend lint:** ok.
- **Frontend test:** 360/360, mas o `Agenda.test.jsx` não carregava, pelo mesmo motivo.
  - O `BillingPanel.test.jsx` falhou uma vez na conferência de foco e passou isolado 3 de 3.
- **Frontend build:** ok, com um chunk de 752 kB.

### Achados priorizados
| # | Sev | Onde | Problema | Resultado |
|---|---|---|---|---|
| 1 | MEDIUM | `appointmentsListController.test.js`, `Agenda.test.jsx` | Os testes dependiam do Supabase real (`.env`) | Corrigido (`a11bead`) |
| 2 | LOW | `BillingPanel.test.jsx:208-221` | Teste instável na conferência de foco | Corrigido (`f6b076c`) |
| 3 | LOW | `accessLog.js:60`, `DataRights.jsx:56`, `BusinessPanel.jsx:61` | `.catch(() => {})` vazio | Pulado (não é bug, ver Desenvolvedor) |
| 4 | LOW | build do frontend | Bundle de 752 kB | Pulado (refatoração média) |

Itens verificados e sem problema:
- `supabaseAdmin` só é importado pelos 3 stores permitidos.
- Os preços batem entre backend e frontend (35/175/315).
- Todas as tabelas têm RLS.
- Não há `.only` nem `TODO`.
- Os `console.log` estão só em `server.js`.

### Dependências
- `npm audit`: 0 vulnerabilidades high, critical ou moderate nos dois apps.
- `npm outdated`:
  - vite 8.4.1 → 8.4.2 (patch)
  - @playwright/test 1.65.2 → 1.66.0
  - jsdom 26 → 31 (major, só dev)

### Externo
- **Asaas:** saiu o Pix Automático em assinaturas via API (impacto baixo). Os webhooks ficam guardados por 14 dias e o token é obrigatório, o que o projeto já usa.
  - https://docs.asaas.com/changelog
  - https://docs.asaas.com/docs/about-webhooks
- **Supabase JS e Resend:** não pesquisados.

---

## Relatório do Desenvolvedor

Trabalhei na worktree e na branch de ontem (`manutencao/2026-12-10`). Hoje só entraram correções em testes.

### Corrigido
- `a11bead`: o `appointmentsListController.test.js` e o `Agenda.test.jsx` agora mockam os clientes Supabase, como os outros testes já fazem.
  - No `Agenda.test.jsx`, o Supabase entrava por esta cadeia de imports: `useBookingNotifications` → `notificationApi` → `api.js` → `lib/supabase.js`.
  - Os dois testes falhavam antes da correção e passam depois.
- `f6b076c`: a conferência de foco no título "Último passo: cadastrar o cartão" agora espera com `waitFor`, porque o componente move o foco num `useEffect` (`BillingPanel.jsx:101-106`). A falha não foi reproduzida localmente em 3 rodadas.

### Verificação (sem `.env`)
- Backend: 493/493 ok.
- Frontend: lint ok, 374 testes ok em 56 arquivos, build ok.
- RLS: não se aplica.

### Pulado
- `accessLog.js:60`: se o `mkdir` falhar, o `append` seguinte falha com ENOENT e já registra o erro. Nada é engolido em silêncio.
- `.catch` vazios no frontend: são opcionais.
- Code-splitting do bundle: é uma refatoração média.
- vite 8.4.2 e Playwright: ficam para outro dia. O jsdom 31 é major e precisa de decisão humana.
- `isAuthOutage` e o 409 do Resend: falta evidência. Confirmar no supabase-js e no Resend antes de mudar.
- Dependem de decisão humana: Pix no teste grátis, preços repetidos, migrations no remoto e troca de plano no Asaas real.

### Para revisar
```
git -C "/home/theluquinhass/Documents/Lucas Caetano/Startup/NAVAL-manutencao-2026-12-10" log --oneline master..
```
