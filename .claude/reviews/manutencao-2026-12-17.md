# Manutenção diária — 2026-12-17

## Resumo
- **Status: 🟢 tudo ok.** Nenhum achado crítico, alto ou médio. Backend 592 testes, frontend 450 testes, lint e build ok; CI verde em `125eb02`, que é a versão do GitHub e do servidor.
- **Branch criada:** nenhuma. Não houve correção que se justificasse.
- **Manutenção de 16/12:** feita por outra sessão, já em produção: `dcc7e7d` (tempo limite de 10 s no envio de push) e `125eb02` (foco no formulário ao trocar a forma de pagamento). Não deixou relatório em `.claude/reviews/`.
- **Produção, últimas 24 h:** sem erros no Postgres, na API do Supabase (5xx) nem no Auth. O log da API do NAVAL está limpo desde o último deploy (cerca de 23 h).
- **Notificações no celular:** 0 aparelhos cadastrados em produção. O envio real com o `web-push` 4 segue sem teste.
- **Precisa de decisão humana:**
  - dividir o bundle de 775 kB (219 kB gzip), que pesa no agendamento público pelo celular — tarefa própria;
  - ativar as notificações num celular e usar o botão de teste;
  - testes reais no Asaas (Pix de R$ 175 e troca de plano);
  - ligar a proteção contra senhas vazadas no Supabase Auth;
  - Pix durante o teste grátis dar +7 dias de tolerância (produto).
- **Sem pressa:** avisos de desempenho do banco (17 chaves estrangeiras sem índice, 3 policies); `react-router-dom` 7.18.8; idempotência do Resend por mais de 24 h (não investigada).

---

## Verificações do orquestrador
- **Riscos do push descartados:** o `web-push` 4.0.0 usa a opção `timeout` (`web-push-lib.js:217` e `:390`); o erro não tem `statusCode`, e só 404/410 apagam o aparelho.
- **Migration `202612130002` (grant do push):** aplicada em produção. Pendência fechada.
- **Volume em produção:** 5 barbearias, 285 agendamentos, 21 movimentações de estoque, 0 aparelhos com push.
- **Auth, 24 h:** 121 respostas 200, 1 resposta 303 e 11 logins; nenhum erro.

---

## Relatório do Leitor

### O que mudou
2 commits em 26 h, ambos de 16/12, com o diff lido por completo:
- `dcc7e7d` fix(push) — `timeout: 10_000` no `web-push`, para um serviço mudo não travar a requisição.
- `125eb02` fix(billing) — `useLayoutEffect` no lugar de `useEffect` para devolver o foco quando a forma de pagamento muda; corrigia também uma falha ocasional do CI.

### Sinais de risco
- Dois sobre o `timeout` do push (baixa), descartados acima. Na mudança de foco, nenhum.

### Produção (Supabase)
- **Segurança:** iguais aos de 15/12 e esperados; proteção contra senhas vazadas desligada.
- **Desempenho (baixa urgência):**
  - 17 chaves estrangeiras sem índice: `appointments` (customer_profile, service_id), `customer_opt_out_events` (2), `customer_reminders` (2), `expenses.category_id`, `inventory_movements` (4), `payment_refunds.payment_id`, `payments.appointment_id`, `push_subscriptions.user_id`, `sale_items` (2), `sales.created_by`;
  - `auth_rls_initplan` em 3 policies de `barbershops` (read, insert, update);
  - duas policies permissivas de SELECT em `barbershop_working_hours`;
  - 3 índices nunca usados: `sale_items_sale_id_idx`, `inventory_movements_product_created_at_idx`, `billing_events_barbershop_received_idx`.
- **Logs:** nenhum erro ou fatal no Postgres, nenhum 5xx na API.
- **Migrations:** `list_migrations` veio vazio (aplicação manual). `verify_migrations.sql` não foi rodado.

### Pendências
- Abertas: senhas vazadas, testes reais no Asaas, Pix +7 dias, bundle, idempotência do Resend.
- Fechadas: atualização de dependências (`103cf4f`), `202612130002`, `master` local em dia.

---

## Relatório do Pesquisador

### Verificações
- backend 592 ok; frontend lint ok, 450 testes ok, build ok (aviso de chunk de 775 kB); `npm audit --omit=dev` sem high/critical. Sem e2e e RLS.

### Achados (todos LOW)
| # | Onde | Problema | Situação |
|---|---|---|---|
| 1 | `apps/frontend` (bundle) | 775 kB, 219 kB gzip | Pulado: tarefa própria, com e2e |
| 2 | `PushSection.jsx:80`, `utils/push.js:78`, `DataRights.jsx:56`, `BusinessPanel.jsx:61`, `notificationSound.js:23` | `.catch(() => {})` vazio | Aceitável: limpeza de melhor esforço |
| 3 | `Dashboard/index.jsx:134` | `new Date()` | Não é bug: só compara instantes |

`npm outdated`: só `react-router-dom` 7.18.7 → 7.18.8. Sem problema: `supabaseAdmin`, RLS nas tabelas, preços, dinheiro, `.only`/`TODO`. RLS, agendamento público e auth não foram examinados a fundo.

### Externo
- Asaas: nada de dezembro na busca, que não garante cobertura (https://docs.asaas.com/changelog). Supabase JS e Resend não foram pesquisados.

---

## Relatório do Desenvolvedor

**Nada a corrigir.** Sem branch, worktree ou commit. Decidiu a partir dos relatórios, sem reler o código nem rodar testes.

### Pulado
- **Decisão humana:** bundle (mexe nas rotas e exige tratar chunk antigo que some após um deploy); índices e policies (migration manual, sem ganho perceptível no volume atual); senhas vazadas; testes reais no Asaas; Pix +7 dias.
- **Sem ação hoje:** `react-router-dom` (patch), `.catch` vazios, `new Date()`, idempotência do Resend (sugere que o Pesquisador investigue na próxima rodada).
