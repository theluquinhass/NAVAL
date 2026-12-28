# Manutenção diária — 2026-12-28

## Resumo
- **Status:** 🟡 3 correções, revisar a branch.
- **Branch:** `manutencao/2026-12-28` (worktree `../NAVAL-manutencao-2026-12-28`), sem migration:
  - `af559b8`: o Início se atualiza sozinho quando chega um agendamento pelo link público.
  - `ee018e5`: a duração do serviço vai até 1440 minutos (24 horas).
  - `3545853`: a lista de serviços do painel vem em ordem de nome.
  - Verificação: backend com 680 testes ok; frontend com lint ok, 557 testes ok e build ok. Playwright não rodou.
- **Produção:** `d19a0a2`, sem 4xx ou 5xx na API na janela consultada.
- **Decisões suas:**
  1. **Liberar `dataExport.js` e `LegalGate.jsx`?** Os dois ficaram de fora porque a branch `feat/compliance-fase-1` mexe neles. Essa branch já está inteira na `master` (`73d48f6`) e não tem worktree aberta. Correções que esperam:
     - a planilha "Agendamentos" exporta horário em UTC (3 h adiantado em Fortaleza), status em inglês e um código no lugar do nome do serviço (MEDIUM);
     - a tela de aceite dos termos não tem botão "Sair".
  2. **Exportar ou excluir a conta sem aceitar os termos:** hoje não é possível. Deve ser?
  3. **Continuam pendentes:** entrada de estoque sem proteção contra repetição (migration), 409 na venda (migration), senhas vazadas, desativar serviço, fuso por barbearia, exportação LGPD, regra de reenvio, Pix Automático nas assinaturas antigas, chave `sb_secret_`, backup ou plano Pro.

---

## Relatório do Leitor

### O que mudou
Nenhum commit novo depois de `d19a0a2` (27/12), que publicou as manutenções de 26/12 e 27/12. A releitura dos 6 commits de correção não mostrou problema novo.

### Sinais de risco (já conhecidos, severidade baixa)
- **`SaleForm.jsx:16`:** se a venda foi gravada, a resposta se perdeu e o dono muda itens ou pagamento, o reenvio cria uma segunda venda. É a regra adotada nos formulários.
- **`barbershopController.js:7`:** um reenvio idêntico viola `slug` e `user_id` ao mesmo tempo. Se o Postgres informar só a de `slug`, a resposta continua `PROFILE_SLUG_CONFLICT`. A ordem dos índices em produção não foi verificada; confiança baixa.

### Produção (NAVALDB)
- **Advisors:** os mesmos de ontem, sem item novo. A proteção contra senhas vazadas continua desligada.
- **Logs (27/12 19:50 a 28/12 19:50 UTC):**
  - API: 167 requisições, todas 200, menos uma 201 (bloqueio de horário).
  - Postgres: um "Connection reset by peer" (LOG) às 07:18 UTC.
  - Auth e pgbouncer: sem erros.
- **Uso:** nenhuma criação de agendamento público nem gravação de pagamento na janela.
- **Não verificado:**
  - 27/12 das 10:00 às 19:50 UTC, que inclui as primeiras horas depois do deploy: a consulta voltou vazia, provavelmente pela retenção do plano grátis.
  - Logs do backend Express, que essas ferramentas não alcançam.
- **Migrations:** a mais recente é a `202612240001`, já aplicada.

---

## Relatório do Pesquisador

**Verificações**
- Backend: 678 testes ok em 13 execuções. A falha instável de ontem não reapareceu.
- Frontend: lint ok, 552 testes ok, build ok.
- `npm audit`: sem vulnerabilidades.
- `npm outdated`: só patches e minors.
- RLS: não rodou.

| # | Severidade | Onde | Problema | Situação |
|---|---|---|---|---|
| 1 | MEDIUM | `utils/dataExport.js:34-41` | Planilha "Agendamentos" com horário em UTC, status em inglês e UUID no lugar do serviço. O fuso foi deduzido do padrão do Supabase. | Pendente (decisão 1) |
| 2 | LOW | `Dashboard/index.jsx:111-129` | O Início não recarregava quando chegava um agendamento novo. | Corrigido (`af559b8`) |
| 3 | LOW | `components/legal/LegalGate.jsx` | A tela de aceite dos termos não tem "Sair". | Pendente (decisão 1) |
| 4 | LOW | `serviceValidation.js:42` | Duração do serviço sem limite. | Corrigido (`ee018e5`) |

**Já conhecidos**
- Lista de serviços sem ordem: corrigido (`3545853`).
- Histórico do cliente sem "tentar novamente" (`Customers/index.jsx:420`): pendente.
- CI com `actions/checkout@v4` e `actions/setup-node@v4`, que usam Node 20: pendente.

### Externo
- **Asaas, Supabase e Resend:** nenhuma mudança nova com impacto concreto.
- **A conferir:** o changelog do Asaas, que não traz datas, cita webhooks de bloqueio cautelar em créditos Pix. O efeito no NAVAL não foi verificado.

---

## Relatório do Desenvolvedor

### Corrigido
- **`af559b8` fix(frontend): reload the home page when a new booking arrives**
  - Atualiza os números e os próximos clientes sem voltar para "Carregando". Se a atualização falhar, aparece o erro com "Tentar novamente".
  - Teste: `Dashboard/Dashboard.test.jsx` (novo).
- **`ee018e5` fix: limit the service duration to 24 hours**
  - Mensagem: "A duração deve ser de no máximo 1440 minutos (24 horas)."
  - O limite não é 720, como sugerido, para não barrar serviços longos que ainda cabem no expediente.
  - Testes: `serviceValidation.test.js` e `Services.test.jsx`.
- **`3545853` fix(backend): list the owner's services by name**
  - Teste: `serviceService.test.js`.

### Verificação
- Backend: 680 testes ok.
- Frontend: lint ok, 557 testes ok (82 arquivos), build ok.
- RLS: não se aplica. Playwright: não rodou.

### Pulado
- **Planilha e botão "Sair":** a branch de compliance altera os dois arquivos.
- **Histórico do cliente:** ficou fora pelo limite de 3 itens por dia.

---

## Conferência do orquestrador
- Li o diff de código das 3 correções (sem os testes) e não achei problema.
- Produção, só leitura: 57 serviços, o mais longo com 120 minutos. Nenhum passa do limite novo.
- `origin/feat/compliance-fase-1` tem o mesmo conteúdo do commit `73d48f6`, que já está na `master`.
