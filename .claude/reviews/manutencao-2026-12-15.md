# Manutenção diária — 2026-12-15

## Resumo
- **Status: 🟢 tudo ok.** Nenhum achado crítico, alto ou médio. Backend 590 testes, frontend 449 testes, lint e build ok (em `c1a877a`); CI verde em `origin/master` (`24da408`).
- **Branch criada:** nenhuma. O Desenvolvedor não encontrou correção que se justificasse.
- **Outra manutenção hoje:** outra sessão já corrigiu dois itens às 09:45, e eles já estão em `origin/master`: `30bfa02` (exportação de dados passa a incluir os bloqueios de horário) e `24da408` (`verify_migrations`).
- **Banco de produção conferido (somente leitura):** aplicadas `202612110001`, `202612130001`, `202612140001`, `202612140002` e `202612150001`. Não conferida: `202612130002` (grant do push).
- **Precisa de decisão humana:**
  - ligar a proteção contra senhas vazadas no Supabase Auth (painel do Supabase);
  - testes reais no Asaas (Pix de R$ 175 e troca de plano);
  - Pix durante o teste grátis dar +7 dias de tolerância (produto);
  - dividir o bundle de 774 kB (era 752 kB em 13/12);
  - atualizações menores em lote; majors `web-push` 4 e `jsdom` 31;
  - idempotência do Resend por mais de 24 h (caso raro, não investigado).
- **`master` local** está 2 commits atrás do remoto: `git pull --ff-only`.

---

## Verificações do orquestrador
- **Advisors de segurança:** só itens esperados — funções `SECURITY DEFINER` intencionais (3 para `anon`, 19 para `authenticated`), `billing_events` com RLS e sem policy (de propósito), `btree_gist` em `public` e proteção contra senhas vazadas desligada. Os advisors de desempenho não foram consultados.
- **Logs da API:** nada além das mensagens de início. Cobrem só desde o último reinício do container (14/12, 22:28 em Fortaleza), porque os logs anteriores somem a cada deploy. Os logs do Supabase (Postgres, Auth) não foram consultados.
- **Servidor:** em `c1a877a`, containers saudáveis. Os 2 commits a mais no remoto só mexem em arquivos de `supabase/`, então não exigem deploy da aplicação.
- **Pendências fechadas:** `67af859` (manutenção de 13/12) está no master e em produção; advisors e migrations, sem leitura em 13/12, foram lidos hoje.

---

## Relatório do Leitor

### O que mudou
9 commits em 14/12 (20:5x a 22:36). Diff completo lido só de `9c9afb5`; de `276d0f2`, a migration `202612140001`; dos outros, resumo de arquivos e mensagem. 3 commits do período não foram detalhados.
- `c1a877a` — container queries no conteúdo do painel, para tablet na horizontal e telas pequenas (só CSS).
- `9c9afb5` — bloqueios só protegem horário que ainda não começou; nova coluna `inventory_movements.occurred_at` (trigger), com a lista paginada por ela; a agenda mostra os atendimentos mesmo se os bloqueios falharem; diálogo de bloqueio aceita "até 00:00"; marcas de lembrete expiram em 3 dias.
- `d2f3302` — movimentações do estoque, mais recentes primeiro, pela data informada (substituído pela ordenação no banco em `9c9afb5`).
- `cafef34` — a home sem ninguém no dia lista até 3 clientes para chamar.
- `39d824b` — sugestão de clientes cadastrados no novo agendamento.
- `276d0f2` — bloqueios de horário (`schedule_blocks`), rotas `/schedule-blocks`, triggers PT409.

### Sinais de risco
- Migration `202612140002`: backfill de `occurred_at` e `SET NOT NULL` na mesma transação (baixa).
- Trigger `inventory_movements_set_occurred_at` só em INSERT: `occurred_at` desatualizaria se a data da venda mudasse depois (baixa).
- `appointments_reject_blocked` ignora agendamento já iniciado: intencional, AGENTS.md atualizado.
- `reminderSentState.js`: marcas antigas de lembrete somem na primeira gravação, e o dono pode reenviar um lembrete (média, só UX).
- `BlockDialog.jsx`: "00:00 até 00:00" continua recusado (baixa).

### Produção (Supabase)
- Não verificado pelo Leitor, por falta do `project_id` (ver "Verificações do orquestrador").

### Pendências de 13/12
- Pix no teste +7 dias, testes reais no Asaas, idempotência do Resend e opcionais (bundle, `jsdom`, atualizações menores): abertas.

### Working tree
- Só `.mcp.json` não rastreado.

---

## Relatório do Pesquisador

### Verificações
- backend 590 testes ok; frontend lint ok, 449 testes ok, build ok (aviso de chunk de 774 kB, 218 kB gzip); `npm audit --omit=dev` sem high/critical. Sem e2e e RLS.

### Achados (todos LOW)
| # | Onde | Problema | Situação |
|---|---|---|---|
| 1 | `apps/frontend` (bundle) | Bundle principal de 774 kB | Pulado: mexe nas rotas, merece tarefa própria |
| 2 | `Agenda/index.jsx:257` | `.catch(() => null)` engoliria o erro dos bloqueios | Falso positivo: tratado com `setBlocksFailed` |
| 3 | `server.js:42,49,55` | `console.log` de início e encerramento | Intencional |
| 4 | `DataRights.jsx:56`, `BusinessPanel.jsx:61`, `PushSection.jsx:80`, `utils/push.js:78` | `.catch(() => {})` vazio | Aceitável: limpeza de melhor esforço |
| 5 | Dependências | `supabase-js` 2.120.1, `vite` 8.4.4, `eslint` 10.17.0, `@playwright/test` 1.66.0; majors `web-push` 4.0.0, `jsdom` 31 | Opcional |

Sem problema: `supabaseAdmin` só nos 3 módulos permitidos; RLS em todas as tabelas; preços iguais; sem `.only`/`TODO`. A checagem de dinheiro sem `toCents` foi só por amostragem (o grep falhou).

### Externo
- Asaas: nada de dezembro (resultado de cache). Há um aviso sem data sobre mudança no formato dos identificadores de cobrança. Supabase JS e Resend não foram pesquisados. Fonte: https://docs.asaas.com/changelog

---

## Relatório do Desenvolvedor

**Nada a corrigir.** Sem branch, worktree ou commit. Não rodou testes, porque não mudou código.

### Sinais conferidos e descartados
- Erro ao carregar bloqueios: falso positivo (`blocksFailed` na linha 263, tela na linha 439, teste em `AgendaBlocks.test.jsx`).
- `occurred_at` desatualizado: busca por texto não achou código que altere `sold_at` ou `refunded_at` depois do cadastro; as permissões do banco não foram conferidas.
- Backfill e `SET NOT NULL`: já em produção.
- Lembretes antigos: acontece uma vez por navegador e se resolve sozinho.
- Formato do id de cobrança: não há `pay_` nem `sub_` fixos em `apps/backend/src`; outros tipos de validação não foram procurados.

### Pulado
- Senhas vazadas (painel do Supabase), bundle, atualizações menores, majors, Pix +7 dias, testes reais no Asaas, idempotência do Resend.
