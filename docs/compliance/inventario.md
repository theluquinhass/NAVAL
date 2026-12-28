# Inventário de tratamento de dados (LGPD, art. 37)

> Modelo simplificado para agente de pequeno porte (Res. CD/ANPD 2/2022). Minuta elaborada com apoio de IA; revisar com advogado. Atualize sempre que surgir um dado, uma finalidade ou um fornecedor novo.
> Última revisão: 28/12/2026. Controlador: Lucas Caetano Salustio Ferreira, CPF 123.801.404-64.

## 1. NAVAL como controlador

| # | Dado | Titular | Finalidade | Base legal | Onde fica | Quem acessa | Retenção | Fornecedores |
|---|---|---|---|---|---|---|---|---|
| C1 | Nome, e-mail, senha (hash) | Barbeiro | Conta e login | Art. 7º, V | Supabase Auth | Barbeiro; responsável pelo NAVAL (suporte) | Até a exclusão da conta | Supabase |
| C2 | Nome do barbeiro, barbearia, telefone, slug, preferências | Barbeiro | Painel e página pública | Art. 7º, V | `barbershops` | Barbeiro; público (nome e slug na página) | Até a exclusão da conta | Supabase |
| C9 | Foto de capa, logo, cor e mensagem da página | Barbeiro; quem aparecer na foto | Página pública e prévia do link | Art. 7º, V | `booking_page_images`, `booking_page_settings` | Público (só com assinatura em dia); o admin vê pela página pública e pode remover | Até trocar, remover ou excluir a conta; até 1 dia no navegador do visitante | Supabase |
| C10 | Origem do cadastro por link de indicação e valor das assinaturas pagas | Barbeiro | Medir o resultado de cada indicação | Art. 7º, IX ([avaliação](legitimo-interesse-indicacao.md)) | `referral_signups`, `referral_payments`; código também no cadastro do Supabase Auth | Painel admin | Até a exclusão da conta; depois só o mês e o valor total, sem identificação | Supabase |
| C3 | CPF ou CNPJ | Barbeiro | Cobrança | Art. 7º, V e II | Asaas (não fica no NAVAL) | Asaas | Prazo fiscal, no Asaas | Asaas |
| C4 | Situação da assinatura, IDs do Asaas | Barbeiro | Liberar e bloquear o acesso | Art. 7º, V | `billing_subscriptions`, `billing_events` | Backend de cobrança; painel admin | Até a exclusão da conta | Supabase, Asaas |
| C5 | Aceite: documento, versão, data, IP, navegador | Barbeiro | Prova do contrato | Art. 7º, VI | `legal_acceptances` | Barbeiro; responsável pelo NAVAL | Até a exclusão da conta [PREENCHER: decidir se mantém a prova por mais tempo] | Supabase |
| C6 | Data, hora, IP, porta, rota, status, conta | Qualquer visitante | Registros de acesso e segurança | Art. 7º, IX e VI | Volume `access-logs` no servidor | Responsável pelo NAVAL, sob sigilo | 186 dias (rotina automática) | Hostinger |
| C7 | IP (em memória, 1 minuto) | Qualquer visitante | Limite de requisições | Art. 7º, IX | Memória da API | Ninguém | 1 minuto | — |
| C8 | Mensagens de suporte | Barbeiro | Atendimento | Art. 7º, V | WhatsApp e e-mail do responsável | Responsável pelo NAVAL | [PREENCHER] | Meta (WhatsApp), [PREENCHER: e-mail] |

## 2. NAVAL como operador (controlador: cada barbeiro)

| # | Dado | Titular | Finalidade (instrução do barbeiro) | Onde fica | Quem acessa | Retenção |
|---|---|---|---|---|---|---|
| O1 | Nome e telefone do cliente | Cliente final | Agendar e gerenciar a agenda | `customers`, `appointments` | Só o barbeiro dono | Até o barbeiro excluir o cliente ou a conta |
| O2 | Horário, serviço, status (inclusive "não compareceu") | Cliente final | Agenda e histórico | `appointments` | Só o barbeiro dono | Idem; após excluir o cliente, fica como "Cliente removido" |
| O3 | Avisos de retorno enviados (texto) | Cliente final | Aviso de retorno | `customer_reminders` | Só o barbeiro dono | Até excluir o cliente ou a conta [PREENCHER: prazo próprio] |
| O4 | Recusas de aviso (quem registrou, quando) | Cliente final | Provar que a recusa foi respeitada | `customer_opt_out_events`, `customers.reminders_opt_out_at` | Só o barbeiro dono | Até excluir o cliente ou a conta |
| O5 | Pagamentos, despesas, vendas e notas | Cliente final (indireto) | Financeiro do barbeiro | `payments`, `expenses`, `sales` e tabelas ligadas | Só o barbeiro dono | Até excluir a conta |

## 3. Fornecedores (suboperadores)

| Fornecedor | Dados | País | Mecanismo de transferência | Contrato |
|---|---|---|---|---|
| Supabase | Todos os de banco e login | Brasil (São Paulo, `sa-east-1`) | Não se aplica | [PREENCHER: link do DPA] |
| Hostinger | Tráfego e registros de acesso | Brasil | Não se aplica | [PREENCHER: link do contrato] |
| Resend | Nome e e-mail do barbeiro (cadastro, senha, confirmação da assinatura); nome e telefone do cliente, serviço e horário (aviso de novo agendamento) | EUA | Cláusulas-padrão da ANPD (declaradas nos textos; formalizar com o Resend) | [PREENCHER: link do DPA do Resend] |
| Asaas | Nome, CPF/CNPJ e e-mail do barbeiro | Brasil | Não se aplica | Termos do Asaas |

## 4. Medidas de segurança (art. 46)

- RLS por barbearia com suíte de testes (`supabase/run_rls_tests.sh`).
- Chave `service_role` restrita a `billingStore.js`, `adminStore.js`, `notificationStore.js` e `referralStore.js` (ver `AGENTS.md`, seção 7).
- HTTPS (Caddy), cabeçalhos de segurança no nginx, containers sem privilégios e só leitura.
- Limite de requisições nas rotas públicas e de pagamento.
- Registros de acesso com permissão 600, em volume próprio.
- Backups: **não há** no plano atual do Supabase (diagnóstico, achado 20). [PREENCHER: rotina de backup adotada, frequência, onde fica e prazo]
