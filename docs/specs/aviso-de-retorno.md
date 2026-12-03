# Clientes: aviso de retorno para novo agendamento

> **Status:** implementada (commit `e8315ae`) · **Versão:** v1 · **Atualizada em:** 29/11/2026
> Reescrita a partir da spec original de 29/11/2026, revisada por PM, Arquitetura, Desenvolvimento e QA e adaptada ao schema e às rotas reais do NAVAL.

## 1. Objetivo

A página **Atendimento → Clientes** deve mostrar quem está demorando para voltar e permitir avisar essa pessoa, pelo WhatsApp, de que ela pode marcar um novo horário.

Hoje a lista **Sua carteira** mostra o total, a busca por nome/telefone e, para cada cliente, nome e telefone. O detalhe traz o botão Editar e o histórico de atendimentos. Quem agenda pela página pública entra na lista automaticamente. Mas a lista não indica quem sumiu: o barbeiro teria que abrir cliente por cliente e fazer a conta de cabeça.

Na v1, o barbeiro precisa **ver quem deve ser chamado**, **mandar a mensagem pelo WhatsApp** e **saber quem já foi avisado**.

**Métrica de sucesso:** percentual de clientes avisados que fazem um novo agendamento em até 7 dias (definição na seção 10).

## 2. Decisões tomadas (29/11/2026)

| Tema | Decisão |
|---|---|
| O que é "atendimento" | Entra na v1 o status **Faltou** (`no_show`) e a ação **Marcar falta** na Agenda, para que faltas não contem como atendimento. |
| Mensagem padrão | **Editável na v1**: o barbeiro configura o template, e a mensagem também pode ser ajustada a cada envio. |
| Nomes | A spec usa o schema real: `barbershops` (o negócio, `profile_id` nas tabelas), `customers`, `appointments`, e as rotas `/customers`, `/profile` e `/appointments`. |
| Onde o estado é calculado | **No banco**, em uma função SQL `security invoker` (respeita o RLS), com o "hoje" no fuso `America/Fortaleza`. Nunca no navegador. |
| Envio | Só manual, via link `wa.me`. O aviso só é registrado se o barbeiro confirmar que enviou. |

## 3. Regras

### 3.1 Definições

Valem para agendamentos do **mesmo cliente** (`appointments.customer_id`) e do mesmo negócio.

| Termo | Definição |
|---|---|
| **Atendimento** | Agendamento com `status = 'confirmed'` e `starts_at < agora`. Um horário de hoje às 08:00, consultado às 10:00, já é atendimento. |
| **Horário futuro** | Agendamento com `status = 'confirmed'` e `starts_at >= agora`. |
| Ignorados | `cancelled` e `no_show` não contam como atendimento nem como horário futuro. |
| **Último atendimento** | O atendimento com o maior `starts_at`. |
| **Dias desde o atendimento** | Diferença em **dias de calendário** entre a data do último atendimento e a data de hoje, ambas no fuso `America/Fortaleza`. |
| **Prazo de retorno** | `barbershops.return_interval_days`, inteiro de 1 a 365, padrão **30**. |
| **Intervalo entre avisos** | Fixo em **7 dias** na v1. |
| **Dias desde o aviso** | Mesma conta de calendário, a partir do aviso mais recente (`customer_reminders.created_at`). |

### 3.2 Estado de retorno (`returnStatus`)

As regras valem **de cima para baixo**; a primeira que se aplicar define o estado.

| # | Condição | `returnStatus` | Selo na lista | Botão de aviso |
|---|---|---|---|---|
| 1 | Tem horário futuro | `scheduled` | "Agendado 30/11" (neutro) | Não |
| 2 | Não tem atendimento | `no_history` | — | Não |
| 3 | `customers.reminders_opt_out = true` | `opted_out` | — | Não |
| 4 | Dias desde o atendimento < prazo | `on_time` | — | Não |
| 5 | Último aviso há menos de 7 dias | `notified` | "Avisado há 2 dias" (neutro) | Reenviar, com confirmação |
| 6 | Caso contrário | `due` (Para chamar de volta) | "Há 42 dias" (dourado) | **Chamar para agendar** |

Exemplos com prazo de 30 dias e hoje = 29/11/2026:
- Último atendimento em 30/10 → 30 dias → `due`.
- Último atendimento em 31/10 → 29 dias → `on_time`.
- Aviso em 23/11 (6 dias) → `notified`. Aviso em 22/11 (7 dias), sem horário futuro → volta para `due`.

### 3.3 Telefone e link do WhatsApp

- Usa sempre o **telefone atual** do cliente (`customers.phone_normalized`), nunca o contato registrado no histórico do agendamento.
- `phone_normalized` tem 10 ou 11 dígitos, sem o 55, e é `null` quando o número é inválido. O número do link é `55` + `phone_normalized`.
- **Telefone inválido** (`phone_normalized` nulo): o botão fica desabilitado, com o motivo "Telefone inválido. Edite o cliente para corrigir."
- **10 dígitos** (provável telefone fixo): o envio é permitido, com o aviso "Este número pode não ter WhatsApp."
- Link: `https://wa.me/55<digitos>?text=<encodeURIComponent(mensagem)>`.

### 3.4 Mensagem

- O template fica em `barbershops.reminder_template`. Se estiver nulo, usa o padrão.
- Variáveis aceitas:
  - `{nome}`: primeiro nome do cliente;
  - `{negocio}`: nome da barbearia;
  - `{dias}`: dias desde o último atendimento;
  - `{link}`: `https://<origem>/book/<slug>`.
- Validação ao salvar: de 1 a 600 caracteres, **deve conter `{link}`**, e variáveis desconhecidas, como `{telefone}`, são recusadas com erro em pt-BR.
- Padrão:

  > Oi, {nome}! Aqui é {negocio}. Já faz {dias} dias desde o seu último atendimento. Quer marcar um novo horário? É só escolher aqui: {link}. Se preferir não receber avisos, responda esta mensagem.

## 4. Experiência na tela

O visual atual se mantém (grafite e destaque dourado, temas claro e escuro). Tudo precisa funcionar em celular de 360 px.

### 4.1 Lista "Sua carteira"

- Filtro segmentado: **Todos** e **Para chamar (N)**. N é o total da fila, respeitando a busca digitada.
- A busca funciona junto com o filtro.
- Em **Para chamar**, a ordem é de quem está há mais tempo sem voltar para quem está há menos.
- Selos conforme a tabela da seção 3.2. Os outros estados não têm selo.
- Fila vazia: "Ninguém para chamar agora", com o texto "Quando um cliente passar de {prazo} dias sem voltar, ele aparece aqui."

### 4.2 Detalhe do cliente

- Novo bloco entre o cabeçalho e o histórico, por exemplo: "Último atendimento há 42 dias · Corte Tradicional".
- `due`: botão principal **Chamar para agendar**.
- `notified`: "Avisado em 27/11 por você". O botão **Reenviar** pede confirmação antes de abrir o envio.
- `scheduled`: "Próximo horário: 30/11 às 10:00". Sem botão.
- Opção **Não enviar avisos a este cliente**, que pode ser desfeita.
- No histórico, o status **Faltou** aparece com selo próprio.

### 4.3 Janela de envio

1. Ao abrir, o estado é consultado de novo (`GET /customers/:id`). Se agora houver horário futuro ou recusa de avisos, a janela explica o motivo e não oferece o envio.
2. Mostra a mensagem já preenchida, editável, com contador de caracteres.
3. **Abrir WhatsApp** abre o link `wa.me` em nova aba.
4. De volta ao sistema, a janela pergunta **"Você enviou a mensagem?"**:
   - **Sim** → registra o aviso (seção 6), mostra o aviso "Aviso registrado" e o cliente vira `notified`.
   - **Não**, ou a janela fechada → nada é registrado.
5. Se o registro falhar, aparece "Não foi possível registrar o aviso." com **Tentar novamente**, que reenvia a **mesma** chave de idempotência.

### 4.4 Configuração "Aviso de retorno"

- Botão na página Clientes que abre uma janela com:
  - **prazo em dias** (1 a 365);
  - **mensagem padrão**, com a lista das variáveis e uma prévia preenchida com dados de exemplo;
  - **Restaurar mensagem padrão**.
- Ao salvar, a lista e o total são recalculados.

### 4.5 Agenda: marcar falta

- Na visão de dia, cada agendamento **confirmado que já começou** ganha a ação **Marcar falta**, com confirmação.
- Agendamento com falta mostra o selo "Faltou" e a ação **Desfazer**, que volta para confirmado.
- Se o horário já tiver sido ocupado por outro agendamento, desfazer retorna conflito: "Esse horário já foi ocupado por outro agendamento."
- Agendamentos futuros não podem ser marcados como falta.

### 4.6 Estados de tela

Previstos:
- carregando;
- fila vazia;
- erro ao carregar, com **Tentar novamente**;
- erro ao registrar o aviso, com nova tentativa;
- telefone inválido, com o botão desabilitado e o motivo;
- cliente sem histórico, sem bloco de retorno e com o texto "Ainda sem atendimentos".

## 5. Dados

Uma nova migration em `supabase/migrations/` com o próximo prefixo, sem editar as existentes.

| Onde | Campo | Regra |
|---|---|---|
| `appointments` | `status` | Inclui `no_show`, via a migration `202611290001_appointment_no_show.sql`; ver Pendências. |
| `barbershops` | `return_interval_days int not null default 30` | `check (return_interval_days between 1 and 365)` |
| `barbershops` | `reminder_template text null` | `check (reminder_template is null or length(reminder_template) between 1 and 600)` |
| `customers` | `reminders_opt_out boolean not null default false` | |
| **nova** `customer_reminders` | `id uuid pk`, `profile_id uuid not null`, `customer_id uuid not null`, `sent_by uuid not null` (auth.uid), `channel text not null default 'whatsapp' check (channel = 'whatsapp')`, `message text not null check (length between 1 and 1000)`, `idempotency_key uuid not null`, `created_at timestamptz not null default now()` | FK composta `(customer_id, profile_id)` → `customers`, igual a `appointments`, para não ser possível apontar para um cliente de outro negócio; `unique (profile_id, idempotency_key)` |

**Índices**
- `appointments (profile_id, customer_id, starts_at)`.
- `customer_reminders (profile_id, customer_id, created_at desc)`.

**RLS em `customer_reminders`**
- `select` e `insert` só no próprio negócio (`profile_id` do dono autenticado) e com `sent_by = auth.uid()`.
- Sem `update` nem `delete`: o histórico de avisos é imutável.
- Casos novos em `supabase/rls_tests.sql`:
  - um dono não lê nem insere avisos de outro negócio;
  - um aviso não pode apontar para cliente de outro negócio;
  - o `anon` não acessa a tabela.

**Função de estado**
- `public.customer_return_statuses(p_search text, p_status text, p_limit int, p_offset int, p_now timestamptz default now())`, com `security invoker`.
- Devolve, por cliente:
  - `return_status`, `last_visit_at`, `last_visit_service`, `next_appointment_at`, `days_since_visit`, `last_reminder_at`;
  - `due_count`, o total da fila com a busca aplicada.
- O "hoje" é `(p_now at time zone 'America/Fortaleza')::date`. O parâmetro `p_now` existe só para testes de virada de dia.

## 6. API

Seguem o padrão atual:
- rotas → controllers → validação + serviços;
- cliente Supabase por requisição, com o JWT do usuário;
- erros no formato `{ error, code }`, em pt-BR.

| Método e rota | O que faz |
|---|---|
| `GET /customers?returnStatus=due&search=&limit=&offset=` | Lista atual, mais os campos de retorno de cada cliente (`returnStatus`, `lastVisitAt`, `lastVisitService`, `nextAppointmentAt`, `daysSinceVisit`, `lastReminderAt`) e `dueCount`. `returnStatus` aceita só `due`. |
| `GET /customers/:id` | Detalhe atual, mais o bloco `returnInfo` com os mesmos campos e `remindersOptOut`. |
| `PATCH /customers/:id` | `{ remindersOptOut: boolean }`. |
| `POST /customers/:id/reminders` | `{ message, idempotencyKey }` → `201 { reminder }`. A mesma chave devolve `200` com o aviso já gravado, sem duplicar. Registra mesmo que o estado tenha mudado depois que a janela abriu. Cliente de outro negócio → `404`. |
| `GET /profile/return-reminder` | `{ returnIntervalDays, reminderTemplate, defaultTemplate }`. |
| `PUT /profile/return-reminder` | `{ returnIntervalDays, reminderTemplate \| null }`, com as validações das seções 3.4 e 5. |
| `PATCH /appointments/:id/status` | `{ status: 'no_show' \| 'confirmed' }`. Só para agendamento do próprio negócio com `starts_at < agora`. Futuro → `400`. Conflito ao voltar para confirmado → `409 SLOT_TAKEN`. |

O frontend gera a `idempotencyKey` uma vez por abertura da janela de envio (`useState(() => newIdempotencyKey())`), como já é feito nas vendas.

## 7. Critérios de aceite

Valem com prazo de 30 dias, novo aviso após 7 dias e hoje = 29/11/2026 (Fortaleza).

**Estado de retorno**
- [ ] Último atendimento em 30/10, sem horário futuro → aparece em **Para chamar**.
- [ ] Último atendimento em 31/10 → **Em dia**.
- [ ] Último atendimento há 60 dias e horário confirmado em 30/11 → **Agendado**, sem botão de aviso.
- [ ] Agendamento cancelado ou com falta não conta como atendimento nem como horário futuro.
- [ ] Horário confirmado de hoje que já começou conta como atendimento, e não como horário futuro.
- [ ] Virada do dia: atendimento em 30/10 às 23:30 de Fortaleza (31/10 02:30Z) conta como 30/10.
- [ ] Cliente cadastrado manualmente, sem histórico → fora da fila.
- [ ] Cliente que recusou avisos → fora da fila e sem botão de envio.
- [ ] Mudar o prazo recalcula a lista e o total.

**Aviso**
- [ ] "Sim" na confirmação → o cliente vira **Avisado** e sai do total da fila.
- [ ] "Não" ou janela fechada → nada é registrado.
- [ ] Dois "sim" com a mesma chave → um único aviso gravado.
- [ ] Aviso há 6 dias → continua **Avisado**. Há 7 dias e sem horário → volta para a fila.
- [ ] Cliente agenda pela página pública → sai da fila na próxima atualização.
- [ ] Telefone inválido → botão desabilitado com o motivo. Telefone com 10 dígitos → envio permitido, com o aviso de possível fixo.
- [ ] O link abre `wa.me/55<digitos>` com a mensagem codificada; acentos e quebras de linha chegam intactos.

**Mensagem e configuração**
- [ ] Template sem `{link}`, vazio, com mais de 600 caracteres ou com variável desconhecida → `400` com mensagem em pt-BR.
- [ ] Prazo fora de 1 a 365 → `400`.

**Faltou**
- [ ] "Marcar falta" só aparece em agendamento confirmado que já começou.
- [ ] Falta marcada → o cliente deixa de contar esse horário como atendimento.
- [ ] Desfazer falta com o horário ocupado → `409` e a mensagem da seção 4.5.

**Segurança e celular**
- [ ] Um dono não vê, não avisa e não muda o status de clientes ou agendamentos de outro negócio (API e suíte RLS).
- [ ] Filtro, selos, janela de envio e configuração funcionam a 360 px, sem rolagem horizontal.

## 8. Testes

- **Backend (`node:test`):** testes de tabela da regra de estado, com instantes UTC fixos e `p_now` injetado; validadores (template, prazo, status); controllers (`404` em outro negócio, idempotência, `409`).
- **RLS (`supabase/run_rls_tests.sh`):** os casos da seção 5, mais `no_show`.
- **Frontend (Vitest):** filtro com busca, selos, bloco do detalhe, janela de envio (sim/não/erro com a mesma chave), configuração, ação "Marcar falta".
- **E2E (Playwright, API simulada, celular e computador):** chamar um cliente da fila até o registro; telefone inválido.

## 9. Ordem de entrega

1. Migration com colunas, tabela, índices, função de estado e RLS, mais os testes RLS. Inclui a decisão sobre a migration `no_show` (ver Pendências).
2. Regra de estado testada e endpoints `GET /customers` e `GET /customers/:id`.
3. `PATCH /appointments/:id/status` e a ação **Marcar falta** na Agenda.
4. `POST` de avisos, `PATCH` de recusa e `GET/PUT /profile/return-reminder`.
5. Tela de Clientes: filtro, selos, detalhe, janela de envio e configuração. A página deve ser dividida em componentes irmãos (`Customers/*`).
6. E2E e revisão no celular.

Estimativa da equipe: 5 a 7 dias com testes, contando a entrada de Faltou e do template editável.

## 10. Métrica

- **Retorno atribuído:** um agendamento `confirmed` do mesmo `customer_id`, criado (`created_at`) em até 7 dias depois do aviso. Vale tanto o feito pela página pública quanto o feito pelo barbeiro.
- **Taxa:** avisos com retorno atribuído ÷ avisos registrados, por período.
- **Limitação conhecida:** o "sim" é declarado pelo barbeiro, já que o `wa.me` não confirma o envio. A métrica mede avisos registrados, não mensagens entregues.

## 11. Privacidade (LGPD)

- Nenhum envio automático. Cada aviso exige uma ação do barbeiro e registra quem avisou e quando.
- Recusa de avisos por cliente, respeitada na fila e na API.
- Toda mensagem termina com uma frase fixa de como parar de receber (`REMINDER_OPT_OUT_NOTICE`), fora do texto editável; a API recusa registrar aviso sem ela.
- Cada recusa ou reativação fica em `customer_opt_out_events` (quem registrou e quando), gravada por trigger; `customers.reminders_opt_out_at` mostra a data da recusa atual no painel.
- **A confirmar com o responsável por LGPD:** a base legal do contato (por exemplo, legítimo interesse na relação de atendimento) e o tempo de guarda de `customer_reminders`. Ver `docs/compliance/diagnostico.md`.

## 12. Fora da v1

- envio automático, API oficial do WhatsApp e envio em massa;
- SMS e e-mail;
- prazo por serviço ou pela frequência de cada cliente;
- intervalo entre avisos configurável (fica fixo em 7 dias);
- vários profissionais por negócio e permissões por usuário (hoje cada barbearia tem um único dono);
- cancelar agendamento pelo painel (não existe rota para isso hoje e não faz parte desta entrega).

## 13. Pendências

- **Migration `no_show`:** o arquivo `supabase/migrations/202611290001_appointment_no_show.sql` e a mudança em `supabase/rls_tests.sql` existem no working tree, sem commit. É preciso confirmar de quem são e se entram como estão, antes da etapa 1.
- **Validar a necessidade** com 2 ou 3 barbeiros de Parelhas: eles já chamam de volta os clientes sumidos pelo WhatsApp?
- **Contagem N com busca:** a spec define que N respeita a busca. Confirmar se a preferência é mostrar sempre o total da fila.
- **LGPD:** ver a seção 11.
