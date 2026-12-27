# Manutenção diária — 2026-12-27

## Resumo
- **Status:** 🟡 3 correções, revisar a branch.
- **Branch:** `manutencao/2026-12-27` (worktree `../NAVAL-manutencao-2026-12-27`), sem migration:
  - `757903b`: o calendário do novo agendamento e do bloqueio não fecha mais ao tocar no nome do mês, nos dias da semana ou no rodapé.
  - `5d0208c`: a página pública mostra "Informe o nome." e as outras mensagens sem o nome interno do campo; os campos param em 100 e 25 caracteres.
  - `6afd035`: a Agenda tira o erro de uma falha anterior quando a recarga dá certo.
  - Verificação: backend 675/675; frontend com lint ok, 543 testes e build ok.
- **A branch de 26/12 continua sem merge.** As duas não alteram os mesmos arquivos, então entram sem conflito em qualquer ordem.
- **Produção:** `89abb3d`. A API não teve nenhum 4xx ou 5xx. Houve 3 agendamentos e 1 pagamento.
- **Decisões suas:** as mesmas de ontem:
  - entrada de estoque sem proteção contra repetição (migration);
  - 409 na venda (migration);
  - proteção contra senhas vazadas;
  - desativar serviço, fuso por barbearia, exportação LGPD, regra de reenvio, Pix Automático nas assinaturas antigas, chave `sb_secret_`;
  - backup ou plano Pro.

---

## Relatório do Leitor

### O que mudou
A `master` e a `origin/master` continuam em `89abb3d`, sem commit novo. A branch `manutencao/2026-12-26` (`1827ae8`, `84358d1`, `acbec20`) existe só no local, não foi mergeada, e a worktree dela está limpa. Há dois arquivos não rastreados: o relatório de 26/12 e `.mcp.json`.

### Sinais de risco
- **`SaleForm.jsx:16` (branch de 26/12):** se a venda foi gravada, a resposta se perdeu e o dono muda os itens ou o pagamento, o reenvio cria uma segunda venda. É a regra escolhida pelo dono para os formulários; severidade baixa.
- **`barbershopController.js` (branch de 26/12):** um reenvio idêntico viola duas restrições ao mesmo tempo, e o Postgres informa só uma. Se o índice de endereço for mais antigo que o de `user_id` em produção, a resposta continua `PROFILE_SLUG_CONFLICT`. A ordem não foi verificada; confiança baixa.

### Produção (NAVALDB)
- **Advisors:** os mesmos de ontem. A proteção contra senhas vazadas continua desligada. Também aparecem:
  - `btree_gist` no schema `public`;
  - `billing_events` sem policy;
  - funções `SECURITY DEFINER` executáveis por `anon` (5) e por `authenticated` (21);
  - 17 chaves estrangeiras sem índice;
  - 3 policies com initplan;
  - 3 índices sem uso;
  - 1 tabela com policies duplicadas.
- **Logs:**
  - API: 365 respostas 200 e 4 respostas 201, nenhum 4xx ou 5xx.
  - Postgres: um "Connection reset by peer" (LOG) às 07:18 UTC.
  - Auth e pgbouncer: limpos.
- **Uso:** 3 agendamentos e 1 pagamento.
- **Migrations:** não há migration nova. A mais recente é a `202612240001`, já aplicada.

---

## Relatório do Pesquisador

**Verificações**
- Backend: na 1ª execução, 673 de 674, com um teste instável cujo nome se perdeu na saída. As repetições deram 674 de 674, inclusive sob carga de CPU.
- Frontend: lint ok, 532 testes ok, build ok.
- `npm audit`: sem vulnerabilidades.
- `npm outdated`: só patches e minors, os mesmos de ontem.

| # | Severidade | Onde | Problema | Situação |
|---|---|---|---|---|
| 1 | MEDIUM | `Agenda/AppointmentDialog.jsx:271`, `BlockDialog.jsx:121,125,133` | O calendário dentro de `<label>` fecha ao tocar fora dos botões de dia. | Corrigido (`757903b`) |
| 2 | LOW | `Agenda/index.jsx:253-278` | O erro continua na tela depois de uma recarga com sucesso. | Corrigido (`6afd035`) |
| 3 | LOW | `Customers/index.jsx:150-151,417` | Não há como tentar de novo o histórico do cliente que falhou. | Pendente (fica para amanhã) |
| 4 | LOW | `appointmentValidation.js:41,56`, `Booking/index.jsx:350` | Mensagens com "customerName"/"customerPhone" na página pública. | Corrigido (`5d0208c`) |
| 5 | LOW | `serviceService.js:10-13` | A lista de serviços do painel não tem ordem definida. | Pendente (só adicionar `.order('name')`) |

### Externo
- **Asaas e Supabase:** nada com impacto.
- **Resend:** um suposto incidente de envio em 15/12 aparece só em site de terceiros, sem confirmação oficial. Se for real, algum aviso de agendamento de um intervalo de 2 minutos pode não ter saído.

---

## Relatório do Desenvolvedor

### Corrigido
- **`757903b` fix(frontend): keep agenda calendars open when clicking outside the day buttons**
  - O rótulo do campo de data agora fica separado do calendário, como na página pública.
  - Teste novo: `Agenda/AgendaDatePickers.test.jsx`, com 9 casos que falhavam antes da correção.
- **`5d0208c` fix: show plain name and phone errors on the public booking page**
  - Mensagens novas:
    - "Informe o nome."
    - "O nome deve ter no máximo 100 caracteres."
    - "Informe um telefone válido, com 7 a 15 dígitos. Ex.: (11) 98765-4321."
  - Os campos de nome e telefone têm `maxLength` de 100 e 25.
  - Testes: `appointmentValidation.test.js` e `Booking.test.jsx`. Três asserts antigos foram atualizados para o texto novo; a regra validada continua a mesma.
- **`6afd035` fix(frontend): clear the agenda error after a successful reload**
  - Teste: `Agenda.test.jsx`.

### Verificação
- Backend: 675 de 675 testes ok.
- Frontend: lint ok, 543 testes ok, build ok.
- RLS: não se aplica.

### Pulado
- **Pesquisador #3 e #5:** ficaram fora pelo limite de 3 itens por dia.
- **Pendências do Leitor:** precisam de decisão do dono ou de migration.
