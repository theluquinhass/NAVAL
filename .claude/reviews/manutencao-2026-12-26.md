# Manutenção diária — 2026-12-26

## Resumo
- **Status:** 🟡 3 correções, revisar a branch.
- **Branch:** `manutencao/2026-12-26` (worktree `../NAVAL-manutencao-2026-12-26`). Não há migration nova.
  - `1827ae8`: na venda de produto, corrigir produto, quantidade ou forma de pagamento depois de uma falha cria uma venda nova, em vez de a tela dizer "Venda registrada" e guardar a venda antiga. É a mesma regra que você escolheu no Financeiro.
  - `84358d1`: quem já tem barbearia e reenvia o cadastro vê "Sua barbearia já está cadastrada" e vai para o painel, em vez de "endereço já em uso".
  - `acbec20`: o endereço sugerido no cadastro fica limitado a 80 caracteres, e a mensagem de erro passa a falar do tamanho.
  - Verificação: backend com 677 testes ok; frontend com lint ok, 541 testes ok e build ok.
- **Produção:** `89abb3d`, sem erros do app. O banco usa 15 MB de 500 MB, com 6 barbearias.
- **Decisões suas:**
  1. **Entrada de estoque sem proteção contra repetição:** repetir uma entrada depois de uma falha de rede soma o estoque duas vezes e cria duas despesas. A correção exige migration nova (esforço médio). Fazemos num dia dedicado?
  2. **Continuam pendentes:** desativar serviço, fuso por barbearia, exportação LGPD, senhas vazadas, reenvio com valor corrigido, Pix Automático nas assinaturas antigas, chave `sb_secret_` e backup.

---

## Relatório do Leitor

### O que mudou
Entraram 4 commits, todos já descritos no relatório de 25/12 (`32d1301`, `3b1b1ad`, `b60651a`/`98a4296` e `89abb3d`). O CI está ok, e os diffs não mostram risco.

### Produção (NAVALDB)
- **Advisors:** as mesmas contagens de ontem. A proteção contra senhas vazadas continua desligada.
- **Logs:**
  - API sem 4xx ou 5xx (779 respostas 200, 8 respostas 201, 2 respostas 204).
  - Auth limpo.
  - Postgres: um "Connection reset by peer" às 07:18 UTC e um 42P01 vindo das ferramentas.
- **Tamanho do banco:** 15 MB de 500 MB, com 6 barbearias (medido pelo orquestrador).
- **Uso desde ontem:**
  - A lista de Clientes foi aberta, com no máximo 6 clientes, então o "Carregar mais" não aparece.
  - 3 serviços criados e 6 editados.
  - 3 bloqueios, 2 agendamentos, 1 alteração de horários.
  - 2 gravações de personalização e 2 aparelhos ativando notificação.
  - Nenhum lançamento financeiro novo.

### Pendências
Todas continuam abertas e dependem do dono.

---

## Relatório do Pesquisador

**Verificações**
- Backend: 674 testes ok.
- Frontend: lint ok, 532 testes ok, build ok.
- `npm audit`: sem vulnerabilidades.
- Patches e minors pendentes: `supabase-js`/`auth-js` 2.121.0, `axios` 1.23.0, `vite` 8.4.6, `react-router-dom` 7.18.8, `@vitejs/plugin-react` 6.4.0, `@playwright/test` 1.66.1, `globals` 17.15.1.

| # | Severidade | Onde | Problema | Situação |
|---|---|---|---|---|
| 1 | MEDIUM | `Products/Finance/SaleForm.jsx:29`, RPC `products_sale` | Corrigir a venda depois de uma resposta perdida era descartado sem aviso. | Corrigido na tela (`1827ae8`). Recusar com 409 quando só a data ou a observação mudam exige migration. |
| 2 | MEDIUM | `Products/Movements/index.jsx:71`, `products_record_movement` | Entrada de estoque sem chave de idempotência: o estoque e a despesa podem dobrar. | Pendente (migration). |
| 3 | LOW | `profileValidation.js:41`, `Setup/index.jsx` | Endereço longo, com mensagem de erro que não fala do tamanho. | Corrigido (`acbec20`). |
| 4 | LOW | `barbershopController.js:30` | Reenviar o cadastro de quem já tem barbearia mostrava "endereço já em uso". | Corrigido (`84358d1`). |

### Outras áreas revisadas
Autenticação, recuperação de senha, webhook do Asaas, troca de plano, rate limit, nginx/CSP e service worker: nada com evidência suficiente para listar. Na acessibilidade, só o lint passou.

### Externo
- **Asaas e Supabase:** sem mudança com impacto.
- **Resend:** não confirmado.

---

## Relatório do Desenvolvedor

### Corrigido
- **`1827ae8` fix(frontend): renew sale idempotency key when items or payment change after a failed send**
  - Mudar produto, quantidade, linhas ou forma de pagamento depois de um envio gera chave nova e uma venda nova.
  - Mudar só a data ou a observação mantém a chave, então tentar de novo não duplica a venda.
  - Teste: `SaleForm.test.jsx`.
- **`84358d1` fix: tell an owner who already has a shop to open the panel instead of a slug conflict**
  - Responde 409 `PROFILE_ALREADY_EXISTS` quando a restrição violada é `barbershops_user_id_key`, e a tela leva ao painel.
  - O endereço repetido continua respondendo `PROFILE_SLUG_CONFLICT`.
  - Testes: `profileCreateController.test.js` e `Setup.test.jsx`.
- **`acbec20` fix: cap suggested profile address at 80 characters and explain the size limit**
  - O endereço sugerido no cadastro e em Configurações é cortado em 80 caracteres, sem hífen no fim.
  - Mensagem específica para o tamanho.
  - Testes: `utils/slug.test.js` (novo) e `profileValidation.test.js`.

### Verificação
- Backend: 677 testes ok.
- Frontend: lint ok, 541 testes ok, build ok.
- RLS: não se aplica.

### Pulado
- **Item 2 (entrada de estoque):** exige migration, mudanças na API e na tela, e compatibilidade com o banco antes da migration. Fica para um dia dedicado.
- **409 na venda quando só a data ou a observação mudam:** exige migration na RPC `products_sale`.
