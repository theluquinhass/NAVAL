# Diagnóstico de conformidade jurídica do NAVAL

> Diagnóstico elaborado com apoio de IA. Não é parecer jurídico. Revisar com advogado antes de publicar documentos ou mudar regras de cobrança.
> Legislação de referência: 03/12/2026. Código analisado: commit `cf66a3f` (branch `theluquinhass/politica`).
> Esta etapa só investigou: nenhum arquivo do produto foi alterado.

## Resumo

O NAVAL tem uma base técnica boa para a LGPD: isolamento entre barbearias por RLS com suíte de testes, coleta mínima no agendamento (nome e telefone), nenhum analytics, pixel ou cookie de terceiros, e cartão digitado só no Asaas. **Ainda não está pronto para operar comercialmente.** Faltam todos os documentos legais (Termos, Privacidade, aviso no agendamento), a identificação do fornecedor no site (Decreto 7.962/2013), um caminho de arrependimento com reembolso em 7 dias, e meios de excluir e exportar dados de clientes e de conta. O mais urgente: (1) Termos e Privacidade com aceite registrado no cadastro; (2) aviso de privacidade na página pública de agendamento; (3) exclusão de cliente e de conta; (4) arrependimento e reembolso.

Vários pontos dependem de fatos que não estão no código e que o pedido deixou em branco (quem opera, CNPJ, fornecedores finais). Eles estão em [Perguntas em aberto](#perguntas-em-aberto). Onde a conclusão muda, o relatório traz as duas hipóteses.

## Fatos levantados no código

| Tema | O que o código mostra | Onde |
|---|---|---|
| Banco e autenticação | Supabase (Postgres + Auth), projeto em `us-east-2` (Ohio, EUA) | `docs/deploy.md:19` |
| Servidor da aplicação | Recomendação de VPS na costa leste dos EUA (Hetzner, DigitalOcean, Vultr); ainda não decidido | `docs/deploy.md:19` |
| E-mail transacional | SMTP próprio recomendado (ex.: Resend); hoje, provável SMTP padrão do Supabase | `docs/deploy.md`, seção 3 |
| Pagamento | Asaas (empresa brasileira). NAVAL envia nome, CPF/CNPJ e e-mail; cartão digitado só no Asaas | `apps/backend/src/services/billingService.js:124-131`, `apps/frontend/src/components/billing/SubscribeForm.jsx:13-14` |
| Plano | R$ 35,00/mês, cartão (recorrente) ou Pix (cobrança mensal), primeira cobrança no ato | `apps/backend/src/services/billingRules.js:4`, `billingService.js:212` |
| Tolerância de inadimplência | 7 dias após o fim do período pago | `billingRules.js:5`, `supabase/migrations/202611290004_billing_subscriptions.sql:10-12` |
| Teste grátis | Existe só como concessão manual do admin (`trial`); a primeira cobrança ocorre ao fim do teste | `supabase/migrations/202612020001_billing_trial.sql:1-6`, `apps/frontend/src/utils/billing.js:92-94` |
| Cancelamento | Pelo painel (Configurações → Assinatura), sem retenção; apaga a assinatura no Asaas e mantém acesso até o fim do período pago. Sem reembolso | `apps/backend/src/services/billingService.js:246-257`, `apps/frontend/src/pages/Dashboard/Settings/BillingPanel.jsx:11-22` |
| Mensagens aos clientes | Nenhum envio automático. O barbeiro abre o WhatsApp pelo link `wa.me` e envia do próprio número; NAVAL registra o texto enviado | `docs/specs/aviso-de-retorno.md:249-254`, `supabase/migrations/202611290002_customer_return_reminders.sql:31-46` |
| Analytics, pixels, cookies | Nenhum. Fontes servidas localmente. Só `localStorage` (sessão do Supabase, tema, aviso de link compartilhado) | `apps/frontend/index.html`, `apps/frontend/src/contexts/ThemeContext.jsx:16,62`, `apps/frontend/src/components/shareBookingLinkState.js:7,15` |
| Links externos | Google Agenda (só se o cliente clicar; leva nome da barbearia e serviço) e WhatsApp | `apps/frontend/src/utils/calendarEvent.js:11`, `apps/frontend/src/components/ShareBookingLink.jsx:21` |
| Uso próprio de dados de clientes | Nenhum no código (sem estatística entre barbearias, IA ou diretório). O painel admin lê só barbearias e assinaturas | `apps/backend/src/services/adminStore.js:15-38` |

## Mapa de dados

| Dado | Titular | Finalidade | Base legal provável | Papel do NAVAL | Retenção hoje | Onde está |
|---|---|---|---|---|---|---|
| Nome, e-mail, senha (hash) | Barbeiro | Conta e acesso | Execução de contrato (LGPD, art. 7º, V) | Controlador | Indefinida; sem exclusão de conta | Supabase Auth; `apps/frontend/src/pages/Register/index.jsx:32-35` |
| Nome do barbeiro, nome da barbearia, telefone, slug | Barbeiro | Perfil e página pública | Execução de contrato | Controlador | Indefinida | `barbershops` (`supabase/migrations/000000000000_baseline.sql:15-18`); `apps/frontend/src/pages/Setup/index.jsx:54-99` |
| CPF ou CNPJ | Barbeiro | Emissão da cobrança | Execução de contrato; guarda fiscal: obrigação legal (art. 7º, II) | Controlador | Não guardado no banco do NAVAL; fica no Asaas | `SubscribeForm.jsx:45-56` |
| IDs e status de assinatura, eventos de pagamento | Barbeiro | Cobrança e controle de acesso | Execução de contrato | Controlador | Indefinida | `billing_subscriptions`, `billing_events` |
| Nome e telefone do cliente, horário, serviço, status (inclusive "não compareceu") | Cliente final | Agenda do barbeiro | Execução de contrato ou procedimentos preliminares (art. 7º, V), na relação cliente–barbeiro | Operador (barbeiro é controlador) | Indefinida; não há exclusão | `appointments` (`202611230001_scheduling.sql:17-18`), `customers` (`202611250002_customers.sql:38-40`) |
| Histórico de atendimentos e pagamentos | Cliente final | Gestão e financeiro do barbeiro | Execução de contrato; legítimo interesse do barbeiro | Operador | Indefinida | `payments`, `sales` |
| Campos livres `note` / `description` | Pode conter dado de cliente | Anotações financeiras e de estoque | Depende do conteúdo | Operador | Indefinida | `202611250003_finance.sql:25,58,63`; `202611250010_products_inventory_sales.sql:98` |
| Recusa de avisos e avisos enviados (texto completo) | Cliente final | Aviso de retorno (marketing do barbeiro) | Legítimo interesse (art. 7º, IX, e art. 10) ou consentimento; **não definida** | Operador | Indefinida | `customer_reminders`, `customers.reminders_opt_out` (`202611290002_customer_return_reminders.sql:25-46`) |
| IP | Qualquer visitante | Limite de requisições | Legítimo interesse (segurança) | Controlador | Só em memória, por 1 min | `apps/backend/src/middlewares/rateLimit.js:24` |
| IP, data e hora de acesso (logs) | Qualquer visitante | Registro de acesso (Marco Civil, art. 15) | Obrigação legal | Controlador | Logs do nginx/Docker girando em 30 MB; Supabase Auth pelo prazo do plano | `docs/deploy.md`, seção 1.2 |

Não há campo de observação sobre o cliente, foto, CPF do cliente, data de nascimento ou endereço. Isso é ponto positivo e deve continuar assim.

## Achados

Ordenados por risco. Classe: **Obrigatório**, **Orientação oficial**, **Boa prática** ou **Depende**.

| # | Item | Classe | Fundamento | Por quê (em linguagem simples) | O que fazer no produto | Risco |
|---|---|---|---|---|---|---|
| 1 | Não há Termos de Uso nem Política de Privacidade, e o cadastro não registra aceite (`Register/index.jsx:32-35`) | Obrigatório | LGPD, art. 9º; CDC, art. 46 e art. 54, §§ 3º e 4º; Decreto 7.962/2013, art. 4º, I e IV | Cláusula que o barbeiro não viu antes não o obriga (CDC, art. 46). Sem Termos, regras de cobrança, suspensão e fim de contrato ficam sem respaldo. Sem Política, o NAVAL não cumpre o dever de informar. | Páginas `/termos` e `/privacidade`; checkbox não pré-marcado "Li e aceito os Termos e a Política" no cadastro; tabela `terms_acceptances` (usuário, versão, data, IP); versão aceita mostrada no painel | **Alto**: sem isso não dá para operar; afeta todas as contas |
| 2 | Página pública de agendamento não informa nada sobre tratamento de dados (`apps/frontend/src/pages/Booking/index.jsx:341-368`); "Usamos para confirmar" não diz quem é "nós" | Obrigatório | LGPD, arts. 6º, VI, e 9º | O cliente final dá nome e telefone sem saber que os dados vão para o barbeiro, por meio do NAVAL, nem que podem ser usados para aviso de retorno. É a maior exposição a titulares sem contrato. | Frase em camadas abaixo do botão: "Seus dados vão para {barbearia}, que gerencia seu horário pelo NAVAL. Ele pode te chamar no WhatsApp para lembrar de voltar. Saiba mais", com link para o aviso completo (barbeiro controlador, NAVAL operador, como pedir exclusão). Sem checkbox de consentimento: a base é execução de contrato | **Alto**: todo agendamento é afetado; reclamação de titular cai sobre barbeiro e NAVAL |
| 3 | Rodapé e site não identificam o fornecedor: sem razão social, CNPJ/CPF, endereço nem contato (`apps/frontend/src/pages/LandingPage/sections/SiteFooter.jsx:33-35`) | Obrigatório | Decreto 7.962/2013, art. 2º, I a III | Quem contrata online precisa saber de quem está comprando e como achar a empresa. | Rodapé com nome empresarial, CNPJ (ou CPF), endereço, e-mail e link para Termos e Privacidade; também no painel e na tela de assinatura | **Alto**: exigência objetiva, fácil de fiscalizar pelo Procon |
| 4 | Arrependimento não implementado: cancelar não devolve o valor, só encerra no fim do período (`billingService.js:246-257`; `utils/billing.js:97-100`) | Obrigatório | CDC, art. 49; Decreto 7.962/2013, art. 5º | Contratação online pode ser desfeita em 7 dias com devolução imediata e corrigida. Hoje o barbeiro que desiste no dia 2 perde o valor. | Se a primeira cobrança paga tiver até 7 dias, o botão vira "Desistir e receber o reembolso": estorna no Asaas, cancela a assinatura e encerra o acesso. Texto sobre o direito nos Termos e na tela de assinatura. Com teste grátis, ver item 15 | **Alto**: cada caso vira reclamação; cobrança posterior pode gerar devolução em dobro (CDC, art. 42) |
| 5 | Não há exclusão de cliente final, de agendamento nem de conta; também não há exportação. `customers` e `appointments` não têm permissão `delete` (`202611250002_customers.sql:334-337`; `202611230001_scheduling.sql:37-39`) | Obrigatório | LGPD, art. 18, II, IV, V e VI; art. 16; art. 39; Marco Civil, art. 7º, X | O cliente pode pedir para apagar os dados, e o barbeiro (controlador) precisa de uma ferramenta para atender. O barbeiro também tem direito a sair e levar os dados dele. | (a) "Excluir cliente" no painel: apaga ou anonimiza cliente, agendamentos e avisos (mantendo valores financeiros sem nome); (b) "Exportar dados" (CSV de clientes, agendamentos, financeiro); (c) "Excluir conta" com prazo de exportação e depois eliminação; (d) rotina de eliminação após cancelamento, nos prazos definidos nos Termos | **Alto**: sem ferramenta, nem o barbeiro nem o NAVAL conseguem atender o titular |
| 6 | Transferência internacional sem mapeamento: Supabase nos EUA (`docs/deploy.md:19`), VPS previsto nos EUA, provável e-mail estrangeiro | Obrigatório | LGPD, arts. 33 a 36; Res. CD/ANPD 19/2024 (prazo para cláusulas-padrão encerrado em agosto de 2025) | Dados de todos os titulares ficam fora do Brasil. É permitido, mas exige mecanismo válido (ex.: cláusulas-padrão da ANPD) e transparência. Os EUA não têm adequação reconhecida; a Res. CD/ANPD 32/2026 reconheceu a União Europeia. | Lista de suboperadores (Supabase, VPS, e-mail, Asaas) com país; verificar se o contrato de cada um incorpora as cláusulas-padrão da ANPD; informar na Política e no anexo de dados. Alternativa: mover o Supabase para `sa-east-1` (São Paulo) | **Alto**: atinge 100% dos dados; difícil de corrigir depois do lançamento |
| 7 | Aviso de retorno (marketing) sem base legal definida; o próprio spec deixa em aberto (`docs/specs/aviso-de-retorno.md:254`) | Obrigatório | LGPD, art. 7º, IX, e art. 10 (legítimo interesse, com avaliação e opt-out) ou art. 7º, I (consentimento) | É finalidade diferente do agendamento. Há pontos fortes: envio manual, recusa por cliente (`reminders_opt_out`) e texto padrão com opção de parar (`apps/backend/src/validation/returnReminderValidation.js:9-11`). Falta escolher a base e avisar o cliente. Além disso, o barbeiro pode editar o modelo e **remover** a frase de parar. | Decidir a base (recomendado: legítimo interesse do barbeiro, com teste de balanceamento documentado); citar o aviso de retorno no aviso do agendamento (item 2); exigir no modelo um trecho de opt-out ou anexá-lo automaticamente | **Médio**: volume baixo e envio manual, mas é o fluxo com mais reclamação potencial |
| 8 | Registros de acesso (data, hora, IP) não são guardados por 6 meses: o app não registra; logs do nginx/Docker giram em 30 MB | Depende | Marco Civil, art. 15; Decreto 8.771/2016 alterado pelo Decreto 12.975/2026 (art. 13, § 1º, e art. 15-A: inclui a porta lógica de origem) | Vale se o operador for pessoa jurídica com fins econômicos. Se valer, faltar o registro é descumprimento, e um pedido judicial ficaria sem resposta. | Registrar acesso ao painel e ao agendamento público (data/hora UTC, IP, porta de origem) em armazenamento separado, com acesso restrito e exclusão automática após 6 meses; confirmar o que o Supabase Auth guarda no plano contratado | **Médio**: obrigação clara para PJ; exige decidir onde guardar |
| 9 | Não há canal de privacidade nem encarregado identificado; o único contato é o WhatsApp de suporte (`apps/frontend/src/utils/support.js:5`), visível só para quem já tem conta | Obrigatório | LGPD, art. 41; Res. CD/ANPD 18/2024; Res. CD/ANPD 2/2022 (pequeno porte pode dispensar encarregado, mas mantém canal) | O titular (inclusive o cliente sem conta) precisa de um meio de falar com o NAVAL. | E-mail `privacidade@<domínio>` publicado no rodapé, na Política e no aviso do agendamento; procedimento para repassar ao barbeiro os pedidos sobre a agenda dele | **Médio**: barato de resolver e cobrado em qualquer fiscalização |
| 10 | Tela de assinatura sem sumário do contrato antes de pagar: falta destaque de renovação automática, suspensão após 7 dias de atraso, como cancelar e link dos Termos (`apps/frontend/src/pages/Subscribe/index.jsx:99-101`; `SubscribeForm.jsx:80-83`) | Obrigatório | Decreto 7.962/2013, art. 4º, I; CDC, art. 54, § 4º | O barbeiro precisa ver as regras que limitam direitos antes de clicar em pagar. | Bloco de resumo acima do botão: preço, ciclo, renovação automática, tolerância e suspensão, arrependimento em 7 dias, cancelamento pelo painel e link para os Termos; fonte de no mínimo 16 px | **Médio**: a página já é clara ("Sem fidelidade"), mas omite cláusulas restritivas |
| 11 | Sem confirmação por e-mail da contratação com a versão dos Termos | Obrigatório | Decreto 7.962/2013, art. 4º, III e IV | O barbeiro precisa receber confirmação imediata e conseguir guardar o contrato. | E-mail ao confirmar o primeiro pagamento (webhook) com resumo e link para a versão aceita; o Asaas envia o recibo, mas não os Termos | **Médio** |
| 12 | Sem prazos de retenção definidos para nenhuma tabela; `customer_reminders` guarda o texto inteiro de cada mensagem | Obrigatório | LGPD, art. 6º, III; arts. 15 e 16 | Dado sem prazo fica para sempre e amplia o dano de um vazamento. | Decisão de negócio por tipo de dado (ex.: avisos 12 meses; cliente sem atendimento há X anos; conta cancelada: exportação em 30 dias e depois exclusão); rotina agendada que cumpra os prazos | **Médio** |
| 13 | Sem inventário de tratamento nem plano de resposta a incidentes | Obrigatório | LGPD, art. 37; arts. 46 a 48; Res. CD/ANPD 15/2024 (3 dias úteis; prazo em dobro para pequeno porte; registro por 5 anos) | Sem saber o que existe, não dá para responder ao titular nem comunicar um incidente no prazo. | `docs/compliance/inventario.md` (este mapa de dados vira a base) e `docs/compliance/incidentes.md` com roteiro, contatos e modelo de comunicação ao barbeiro | **Médio** |
| 14 | Campos livres `note` (pagamentos, despesas, estoque) podem receber dado de saúde ou dado de cliente | Boa prática | LGPD, art. 11 (dado sensível) e art. 6º, III | Barbeiro pode escrever "alergia a X" ou nome do cliente numa nota. | Texto de apoio nos campos: "Não anote dados de saúde nem informações pessoais do cliente" | **Baixo**: campos são financeiros, pouco propensos a isso |
| 15 | Teste grátis concedido pelo admin e reativação com cobrança no fim do teste | Depende | CDC, art. 49; CDC, art. 6º, III | Se o teste virar oferta pública com cartão cobrado ao fim, o barbeiro precisa ser avisado antes da primeira cobrança, e a contagem do arrependimento tem nuances. | Hoje o painel avisa a data (`utils/billing.js:92-94`). Se o teste for oferta pública: aviso por e-mail alguns dias antes da primeira cobrança e regra de arrependimento definida nos Termos | **Baixo** hoje (manual) / **Médio** se virar oferta |
| 16 | Não há teste automatizado garantindo que cancelar apaga a assinatura no Asaas (`billingService.js:252-253`) | Boa prática | CDC, art. 42, parágrafo único (devolução em dobro do cobrado indevidamente) | Cobrar depois do cancelamento é o caso clássico de devolução em dobro. O código já faz certo; falta o teste para não regredir. | Teste em `apps/backend/test/billingService.test.js` que chama `cancelSubscription` e confere `asaas.deleteSubscription`, e que uma falha do Asaas não marca como cancelado | **Baixo** |
| 17 | ECA Digital: o agendamento pode ser feito por adolescentes | Depende | Lei 15.211/2025 (vigente desde 17/03/2026); Decreto 12.880/2026, art. 19, § 2º; guia da ANPD sobre escopo (três critérios cumulativos) | Uma agenda de barbeiro não parece atrativa para crianças nem de risco relevante, mas a conclusão precisa ser registrada. A autoavaliação não vincula a ANPD. | Registrar em `docs/compliance/` a avaliação dos três critérios (atratividade, facilidade de acesso, risco relevante). Manter a coleta mínima; não pedir idade | **Baixo** |

**Pontos que já estão bons e devem ser mantidos**

- Isolamento entre barbearias por RLS com suíte própria (`supabase/rls_tests.sql`, 1.242 linhas) e chave `service_role` restrita a dois módulos (`AGENTS.md`, seção 7). Atende LGPD, art. 46.
- Página de agendamento de barbearia bloqueada **não revela inadimplência**: diz só que a barbearia "não está recebendo agendamentos pelo site no momento" (`Booking/index.jsx:266-269`). Atende CDC, art. 42, *caput*.
- Cancelamento pelo próprio painel, sem retenção, em linha com o Decreto 7.962/2013, art. 4º, V.
- Nenhum analytics, pixel ou cookie de terceiros: dispensa banner de cookies hoje (os itens de `localStorage` são estritamente necessários ou de preferência). Se algum dia entrar um script de terceiros, o Guia de Cookies da ANPD passa a valer.
- Cartão digitado só no Asaas; CPF/CNPJ não é guardado no banco do NAVAL.
- Aviso de retorno manual, com recusa por cliente respeitada na fila e na API.

## Plano de implementação em fases

### Fase 1 — Só código (pode começar já, sem esperar advogado)

1. **Exclusão e exportação** (achado 5): excluir/anonimizar cliente; exportar CSV de clientes, agendamentos e financeiro; excluir conta (com prazo de exportação). Migration nova com `delete` ou RPC `security definer`, mais casos na suíte de RLS.
2. **Opt-out obrigatório no aviso de retorno** (achado 7): validar que o modelo tem a frase de parar ou anexá-la automaticamente.
3. **Teste de cancelamento no Asaas** (achado 16).
4. **Registros de acesso** (achado 8), se o operador for PJ: tabela ou log separado com IP, porta de origem, data/hora e expiração de 6 meses.
5. **Infraestrutura para aceite** (achado 1): tabela `terms_acceptances` (usuário, documento, versão, data, IP), checkbox no cadastro, tela de reaceite quando a versão mudar. O texto entra na Fase 2.
6. **Rotinas de retenção** (achado 12): criar o mecanismo agendado; os prazos vêm da Fase 3.
7. **Textos de apoio** nos campos livres (achado 14).

### Fase 2 — Precisa de texto jurídico (minuta com IA, revisão de advogado)

1. Termos de Uso / contrato de assinatura (achados 1, 4, 10, 15).
2. Anexo de tratamento de dados: barbeiro controlador, NAVAL operador, suboperadores e países (achados 5, 6).
3. Política de Privacidade do NAVAL (achados 1, 6, 9).
4. Aviso de privacidade em camadas da página de agendamento (achados 2, 7).
5. Rodapé institucional e sumário do contrato na tela de assinatura (achados 3, 10).
6. E-mail de confirmação de contratação (achado 11).
7. Documentos internos: inventário (art. 37), plano de incidentes, avaliação de legítimo interesse do aviso de retorno, avaliação do ECA Digital (achados 7, 13, 17).

### Fase 3 — Depende de decisão sua ou de advogado

1. **Quem opera o NAVAL** (CNPJ ou CPF): define o rodapé, o Marco Civil art. 15 e o enquadramento como pequeno porte.
2. **Região dos dados**: manter Supabase em Ohio (exige cláusulas-padrão da ANPD com cada fornecedor) ou migrar para São Paulo antes do lançamento. Migrar depois custa mais.
3. **Regra de reembolso** no arrependimento (integral do primeiro pagamento em até 7 dias é o mais seguro) e regra do teste grátis.
4. **Prazos de retenção** por tipo de dado e prazo de exportação após cancelamento.
5. **Base legal do aviso de retorno** (legítimo interesse ou consentimento).
6. **Encarregado**: nomear ou usar a dispensa de pequeno porte, mantendo o canal.

Ordem sugerida: itens 1 e 2 da Fase 3 primeiro (mudam o resto), depois Fase 1 e Fase 2 em paralelo, com a revisão do advogado antes da publicação.

## Perguntas em aberto

1. **Quem opera o NAVAL hoje?** Pessoa física, MEI ou empresa? Qual razão social e CNPJ? Faturamento previsto? (Muda o rodapé, o Marco Civil art. 15 e o regime de pequeno porte.)
2. **Hospedagem final**: o Supabase de produção é o de `us-east-2`? Qual VPS e região você vai usar? Qual provedor de e-mail (SMTP do Supabase, Resend ou outro)?
3. **Teste grátis**: vai continuar só manual pelo admin ou vai virar oferta pública? Vai pedir cartão no início?
4. **Reembolso**: aceita devolver integralmente o primeiro pagamento em até 7 dias?
5. **Uso próprio dos dados**: confirma que o NAVAL não usa, nem pretende usar, dados de clientes finais para marketing próprio, estatística entre barbearias ou IA?
6. **Mensagens**: há plano de envio automático (API oficial do WhatsApp, SMS, e-mail) aos clientes? O spec deixa isso fora da v1.
7. **Plano do Supabase**: por quantos dias ele guarda logs de autenticação e backups?

## Revisão jurídica

Precisa de advogado, especificamente:

- **Termos, Política, anexo de dados e aviso do agendamento** antes de publicar: definem a responsabilidade do NAVAL como operador e as limitações perante o barbeiro.
- **Arrependimento, reembolso, suspensão por inadimplência e teste grátis**: são cláusulas restritivas em contrato de adesão (CDC, arts. 49, 51 e 54).
- **Transferência internacional**: conferir se os contratos do Supabase e do VPS aceitam as cláusulas-padrão da ANPD (Res. 19/2024).
- **Enquadramento**: pequeno porte (Res. 2/2022), Marco Civil art. 15 e conclusão sobre o ECA Digital.
- **Nota fiscal e tributos da assinatura**: fora deste diagnóstico; falar com um contador.

## Fontes conferidas

- [Decreto nº 12.975/2026](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d12975.htm) e [Decreto nº 8.771/2016 compilado](https://planalto.gov.br/CCIVIL_03/_Ato2015-2018/2016/Decreto/D8771.htm): guarda da porta lógica de origem.
- [Lei nº 15.352/2026: ANPD vira agência reguladora](https://www.gov.br/planalto/pt-br/acompanhe-o-planalto/noticias/2026/02/presidente-lula-sanciona-lei-que-cria-a-agencia-nacional-de-protecao-de-dados); [ECA Digital vigente em 17/03/2026](https://www.gov.br/mj/pt-br/assuntos/noticias/sancionado-projeto-que-fortalece-a-anpd-e-fixa-inicio-da-vigencia-do-eca-digital).
- [Guia da ANPD sobre escopo do ECA Digital](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-publica-guia-que-esclarece-quem-deve-cumprir-e-quais-sao-as-responsabilidades-das-plataformas-na-protecao-de-criancas-e-adolescentes) e [página ECA Digital da ANPD](https://www.gov.br/anpd/pt-br/assuntos/eca-digital/eca-digital).
- [Agenda Regulatória da ANPD](https://www.gov.br/anpd/pt-br/assuntos/regulacao/agenda-regulatoria-1): regulamento de direitos dos titulares **ainda em elaboração** (status de 16/07/2026); confirmar no DOU se saiu depois.
- Não reconferidos nesta etapa (textos estáveis; conferir no planalto.gov.br ao redigir): LGPD (Lei 13.709/2018), CDC (Lei 8.078/1990), Marco Civil (Lei 12.965/2014), Decreto 7.962/2013, Res. CD/ANPD 2/2022, 15/2024, 18/2024 e 19/2024.
