# Diagnóstico de conformidade jurídica do NAVAL

> Diagnóstico elaborado com apoio de IA. Não é parecer jurídico. Revisar com advogado antes de publicar documentos ou mudar regras de cobrança.
> Legislação de referência: 04/12/2026 (fontes conferidas listadas no fim).
> Versão 3: fase 2 (minutas e telas) na branch `feat/compliance-fase-1`. A versão 2 incorporou as respostas do dono e a fase 1; a versão 1 (só investigação) partiu do commit `cf66a3f`.

## Resumo

> **Publicação em 04/12/2026:** Termos, Anexo, Política e aviso do agendamento publicados na versão `2026-12-04`, congelada em `apps/frontend/src/legal/versoes/`. O aceite está ligado: todo barbeiro aceita na próxima visita. Por decisão do dono, a publicação foi feita **antes da revisão do advogado**; se ele pedir mudanças, publica-se uma versão nova e todos aceitam de novo. Também falta formalizar com o Resend as cláusulas-padrão da ANPD, que os textos já declaram.

A base técnica para a LGPD era boa (isolamento por RLS, coleta mínima, nenhum rastreador de terceiros) e a **fase 1 fechou as lacunas que dependiam só de código**:
- exclusão de cliente;
- exportação dos dados e exclusão de conta, também para quem está bloqueado;
- frase fixa de "parar de receber" no aviso de retorno, com registro de quem pediu para parar;
- registro de acesso por 6 meses;
- estrutura para registrar o aceite dos Termos;
- dica nos campos de observação.

A **fase 2** produziu as minutas (Termos, Anexo de Tratamento de Dados, Política de Privacidade, aviso do agendamento), as páginas públicas que as exibem como "minuta em revisão", o aviso no formulário de agendamento, o resumo do contrato antes de pagar, os links no rodapé e os documentos internos (inventário, incidentes, legítimo interesse, ECA Digital).

**Ainda não dá para operar comercialmente.** Faltam:
- preencher os `[PREENCHER]` (seus dados, fornecedores, prazos);
- a revisão do advogado e a publicação das versões;
- decidir a região dos dados.

O reembolso em 7 dias já funciona pelo botão "Desistir e receber o reembolso" no painel (Termos, item 7).

Como o NAVAL é operado por **pessoa física**, três pontos mudaram:
- **CPF e endereço no site.** O Decreto 7.962/2013 exige CPF e endereço físico do fornecedor. É um custo de privacidade para você.
- **Marco Civil, art. 15.** Deixou de ser obrigatório, mas o registro de acesso foi mantido por decisão sua.
- **Pequeno porte.** O enquadramento na Res. CD/ANPD 2/2022 fica provável.

## Respostas do dono do projeto (03/12/2026)

| # | Pergunta | Resposta | Efeito no diagnóstico |
|---|---|---|---|
| 1 | Quem opera | Pessoa física, sem previsão de CNPJ. Nome e CPF: **[PREENCHER]** | Achados 3, 8 e 9 reavaliados; achado novo 18 |
| 2 | Hospedagem, servidor e e-mail | **Não respondida** (o modelo da pergunta veio sem preencher) | Achado 6 continua em aberto, nas duas hipóteses |
| 3 | Teste grátis | **Não respondida** | Achado 15 continua "Depende" |
| 4 | Reembolso | Sim: devolve o primeiro pagamento inteiro se o barbeiro cancelar em até 7 dias | Achado 4 vira tarefa só de código |
| 5 | Uso próprio dos dados de clientes | Não usa e não pretende usar | Confirma o NAVAL só como **operador** desses dados; sem achado novo |
| 6 | Mensagens | **Não respondida**; o código mostra envio manual pelo WhatsApp do barbeiro (`wa.me`), sem envio automático | Achado 7 sem mudança de enquadramento; a regra do fornecedor (Meta) só entra se houver envio pela API oficial |

## Fatos levantados no código

| Tema | O que o código mostra | Onde |
|---|---|---|
| Banco e autenticação | Supabase (Postgres + Auth), projeto novo em `sa-east-1` (São Paulo) | Resposta do dono (04/12/2026) |
| Servidor da aplicação | VPS no Brasil; nome do provedor a informar | Resposta do dono (04/12/2026); `docs/deploy.md`, seção 1 |
| E-mail transacional | Resend (EUA) pela API: confirmação da assinatura e aviso de novo agendamento ao dono (este leva nome e telefone do cliente). Login: SMTP do Supabase ou próprio | `apps/backend/src/services/resendClient.js`, `docs/deploy.md` |
| Pagamento | Asaas (empresa brasileira). NAVAL envia nome, CPF/CNPJ e e-mail; cartão digitado só no Asaas | `apps/backend/src/services/billingService.js`, `apps/frontend/src/components/billing/SubscribeForm.jsx` |
| Planos | Mensal R$ 35,00, semestral R$ 175,00 e anual R$ 315,00; cartão (recorrente) ou Pix (uma cobrança por renovação), primeira cobrança no ato; troca de plano vale da próxima cobrança (Termos 2026-12-08) | `apps/backend/src/services/billingRules.js` (`PLANS`) |
| Inadimplência | 7 dias de tolerância após o fim do período pago; página pública não revela o motivo do bloqueio | `billingRules.js:5`, `apps/frontend/src/pages/Booking/index.jsx:266-269` |
| Teste grátis | Só concessão manual do admin (`trial`) | `supabase/migrations/202612020001_billing_trial.sql` |
| Cancelamento | Pelo painel, sem retenção; apaga a assinatura no Asaas; sem reembolso | `billingService.js` (`cancelSubscription`) |
| Mensagens aos clientes | Envio manual pelo WhatsApp do barbeiro; NAVAL registra o texto enviado | `docs/specs/aviso-de-retorno.md` |
| Analytics, pixels, cookies | Nenhum. Só `localStorage` (sessão, tema, aviso de link compartilhado) | `apps/frontend/index.html`, `apps/frontend/src/contexts/ThemeContext.jsx` |

## Mapa de dados

| Dado | Titular | Finalidade | Base legal provável | Papel do NAVAL | Retenção hoje | Onde está |
|---|---|---|---|---|---|---|
| Nome, e-mail, senha (hash) | Barbeiro | Conta e acesso | Execução de contrato (LGPD, art. 7º, V) | Controlador | Até o barbeiro excluir a conta | Supabase Auth |
| Nome do barbeiro, barbearia, telefone, slug | Barbeiro | Perfil e página pública | Execução de contrato | Controlador | Até excluir a conta | `barbershops` |
| CPF ou CNPJ | Barbeiro | Emissão da cobrança | Execução de contrato; guarda fiscal: obrigação legal (art. 7º, II) | Controlador | Não guardado no NAVAL; fica no Asaas | `SubscribeForm.jsx` |
| Versão aceita dos Termos e da Política, data, IP, navegador | Barbeiro | Prova do aceite | Execução de contrato e exercício regular de direitos (art. 7º, VI) | Controlador | Até excluir a conta (ver pergunta 6) | `legal_acceptances` |
| Nome e telefone do cliente, horários, serviço, status | Cliente final | Agenda do barbeiro | Execução de contrato ou procedimentos preliminares (art. 7º, V) | Operador (barbeiro é controlador) | Até o barbeiro excluir o cliente ou a conta | `appointments`, `customers` |
| Avisos enviados e recusas de aviso (quem, quando) | Cliente final | Aviso de retorno (marketing do barbeiro) | Legítimo interesse (art. 7º, IX, e art. 10) ou consentimento; **a definir** | Operador | Até excluir o cliente ou a conta | `customer_reminders`, `customer_opt_out_events` |
| Campos livres `note` / `description` | Pode conter dado de cliente | Anotações financeiras e de estoque | Depende do conteúdo | Operador | Até excluir a conta | `payments`, `expenses`, `inventory_movements` |
| Data, hora, IP, porta, rota, status, conta | Qualquer visitante | Registro de acesso | Legítimo interesse e exercício regular de direitos (o art. 15 do Marco Civil não obriga pessoa física) | Controlador | 186 dias, apagado sozinho | Volume `access-logs` no servidor |

## Achados

Ordenados por risco. Situação: **Resolvido** (fase 1), **Parcial** ou **Aberto**.

| # | Item | Classe | Fundamento | Por quê (em linguagem simples) | O que fazer no produto | Risco | Situação |
|---|---|---|---|---|---|---|---|
| 1 | Termos de Uso e Política de Privacidade não existiam | Obrigatório | LGPD, art. 9º; CDC, arts. 46 e 54, §§ 3º e 4º; Decreto 7.962/2013, art. 4º, I e IV | Cláusula que o barbeiro não viu antes não o obriga. | Publicados na versão `2026-12-04`, com aceite registrado e cópia congelada | ~~Alto~~ | **Resolvido**, pendente revisão do advogado |
| 2 | Página pública de agendamento não informa nada sobre tratamento de dados (`Booking/index.jsx:341-368`) | Obrigatório | LGPD, arts. 6º, VI, e 9º | O cliente dá nome e telefone sem saber que vão para o barbeiro, por meio do NAVAL, nem que podem receber aviso de retorno. | Frase em camadas abaixo do botão, com link para o aviso completo (barbeiro controlador, NAVAL operador, como pedir exclusão). Sem checkbox de consentimento | **Alto** | **Resolvido no produto:** frase abaixo do formulário com link para `/privacidade/agendamento`. Texto ainda é minuta |
| 3 | Site não identifica o fornecedor (`SiteFooter.jsx:33-35`) | Obrigatório | Decreto 7.962/2013, art. 2º, I e II: nome e inscrição no CNPJ **ou CPF**, endereço físico e eletrônico | Quem contrata online precisa saber de quem compra. **Como pessoa física, o NAVAL tem de publicar seu nome completo, CPF e endereço.** | Rodapé e tela de assinatura com nome, CPF, endereço e e-mail. Ver achado 18 | **Alto** | Parcial: o rodapé mostra a identificação assim que `legal/entity.js` for preenchido; os textos já usam esses dados |
| 4 | Arrependimento sem reembolso: cancelar só encerra no fim do período | Obrigatório | CDC, art. 49 e parágrafo único (devolução imediata e atualizada); Decreto 7.962/2013, art. 5º, §§ 1º e 3º (mesmo canal da contratação; aviso à administradora do cartão) | Você decidiu devolver o primeiro pagamento integral em até 7 dias. Falta o produto fazer isso. | "Desistir e receber o reembolso" no painel quando o primeiro pagamento tiver até 7 dias: estorno no Asaas (`POST /payments/{id}/refund`), cancelamento da assinatura e fim do acesso, com teste automatizado. Texto nos Termos | ~~Alto~~ | **Resolvido:** botão "Desistir e receber o reembolso" em Configurações → Assinatura durante os 7 dias. Para a cobrança no Asaas, cancela, estorna o primeiro pagamento inteiro e encerra o acesso no mesmo dia. Termos, item 7, atualizado. Testar no sandbox do Asaas antes de produção |
| 5 | Não havia exclusão de cliente nem de conta, nem exportação | Obrigatório | LGPD, art. 18, V e VI; art. 16; art. 39; Marco Civil, art. 7º, X | O cliente pode pedir para apagar os dados, e o barbeiro precisa de ferramenta para atender. O barbeiro tem direito a sair levando os dados. | **Feito:** "Excluir" no cliente (apaga nome, telefone, avisos e recusas; atendimentos e pagamentos ficam como "Cliente removido"); "Seus dados" em Configurações e na tela de bloqueio (JSON completo + planilhas de clientes e agendamentos); exclusão de conta que cancela a cobrança no Asaas antes e apaga todos os dados e o usuário. Migration `202612040003` | ~~Alto~~ | **Resolvido**. Testar a exclusão de conta em homologação antes de produção (apaga `auth.users`) |
| 6 | Transferência internacional: só o Resend (EUA), nos e-mails | Obrigatório | LGPD, arts. 33 a 36; Res. CD/ANPD 19/2024 (cláusulas-padrão adotadas integralmente e sem alteração) | Banco (São Paulo) e servidor ficam no Brasil. Sai do país só o que vai por e-mail: dados do barbeiro e, no aviso de novo agendamento, nome e telefone do cliente. | Contrato com o Resend incorporando as cláusulas-padrão da ANPD (o DPA europeu dele não basta sozinho), ou um provedor de e-mail no Brasil. Política e Anexo já descrevem a transferência | ~~Alto~~ **Médio**: volume e dados limitados | Parcial: falta o mecanismo com o Resend (advogado) |
| 7 | Aviso de retorno: base legal não definida; o barbeiro podia apagar a frase de parar | Obrigatório | LGPD, art. 7º, IX, e art. 10, § 2º (transparência) ou art. 7º, I; art. 18 | Finalidade diferente do agendamento; o cliente precisa de um jeito fácil de parar, e a recusa tem de ser respeitada e provada. | **Feito:** frase fixa no fim de toda mensagem, fora do texto editável; a API recusa registrar aviso sem ela; cada recusa ou reativação fica em `customer_opt_out_events` com quem registrou e quando, e o painel mostra a data. **Falta:** escolher a base legal (recomendado: legítimo interesse do barbeiro, com teste de balanceamento) e citar o aviso no aviso de privacidade do agendamento | **Médio** | Parcial: o aviso do agendamento cita o aviso de retorno; avaliação em `legitimo-interesse-aviso-retorno.md`; falta validação do advogado |
| 8 | Registros de acesso não eram guardados | Boa prática (para pessoa física) | Marco Civil, art. 15 (obriga só pessoa jurídica com fins econômicos); Decreto 8.771/2016, art. 15-A, incluído pelo Decreto 12.975/2026 (porta lógica de origem) | Mesmo sem obrigação, o registro ajuda a responder a ordem judicial e a investigar incidentes. Vira obrigatório se o NAVAL passar a ser empresa. | **Feito:** um registro por requisição (data, IP, porta, método, rota sem query, status, conta) em arquivos diários com permissão 600, volume próprio, apagados após 186 dias; Caddy e nginx repassam a porta de origem. Ver `docs/deploy.md` | ~~Médio~~ | **Resolvido**. Informar na Política (fase 2) |
| 9 | Canal de privacidade e encarregado | Obrigatório | LGPD, art. 41; Res. CD/ANPD 2/2022 | O titular precisa falar com o NAVAL. | `contato@appnaval.com` na Política, no aviso do agendamento e no rodapé. Encarregado dispensado como agente de pequeno porte; prazo de resposta de 15 dias | ~~Médio~~ | **Resolvido** (confirmar o enquadramento de pequeno porte com o advogado) |
| 10 | Tela de assinatura sem sumário do contrato antes de pagar | Obrigatório | Decreto 7.962/2013, art. 4º, I; CDC, art. 54, § 4º | O barbeiro precisa ver as regras que limitam direitos antes de pagar. | Resumo acima do botão: preço, ciclo, renovação automática, suspensão após 7 dias de atraso, arrependimento em 7 dias, cancelamento pelo painel e link dos Termos | **Médio** | **Resolvido:** bloco "Antes de assinar" no formulário de assinatura (também na reativação) |
| 11 | Sem confirmação por e-mail da contratação com a versão dos Termos | Obrigatório | Decreto 7.962/2013, art. 4º, III e IV | Confirmação imediata e contrato que dê para guardar. | E-mail no primeiro pagamento confirmado com resumo e link da versão aceita | ~~Médio~~ | **Resolvido:** e-mail "Confirmação da sua assinatura do NAVAL" pelo Resend. Vai na primeira ativação, no fim do teste grátis e na reativação, nunca nas renovações. Traz preço, data, forma de pagamento, renovação automática, próxima cobrança, prazo de arrependimento quando houver, regras de cancelamento e atraso, e os links dos Termos e da Política com a versão. Cada versão publicada fica congelada em `/termos/versoes/AAAA-MM-DD` (art. 4º, IV), e o e-mail aponta para ela. **Falta:** configurar `RESEND_API_KEY` em produção |
| 12 | Prazos de retenção | Obrigatório | LGPD, art. 6º, III; arts. 15 e 16 | Dado sem prazo fica para sempre. | Registros de acesso: 186 dias, apagados sozinhos. Conta cancelada: dados guardados até o barbeiro excluir, como os textos dizem. **Ainda falta:** prazo para `customer_reminders` e para contas abandonadas | **Baixo** | Parcial (decisão do dono: sem exclusão automática por enquanto) |
| 13 | Sem inventário de tratamento nem plano de incidentes | Obrigatório | LGPD, arts. 37 e 46 a 48; Res. CD/ANPD 15/2024 (comunicar ANPD e titulares em 3 dias úteis do conhecimento; registro de todo incidente por no mínimo 5 anos) | Sem saber o que existe, não dá para responder ao titular nem comunicar um incidente no prazo. | `docs/compliance/inventario.md` (o mapa acima é a base) e `docs/compliance/incidentes.md` | **Médio** | Parcial: minutas criadas; preencher fornecedores, contatos e backups |
| 14 | Campos livres podiam receber dado de saúde ou de cliente | Boa prática | LGPD, art. 11 e art. 6º, III | Barbeiro pode escrever "alergia a X" numa nota. | **Feito:** dica abaixo dos campos de observação de pagamentos, vendas, despesas e estoque | ~~Baixo~~ | **Resolvido** |
| 15 | Teste grátis | Boa prática | CDC, arts. 6º, III, e 49 | Decisão do dono: teste manual, só para barbearias escolhidas, sem cartão e sem cobrança automática ao fim. | Termos, item 5, descreve exatamente isso | Baixo | **Resolvido** |
| 16 | Teste do cancelamento no Asaas | Boa prática | CDC, art. 42, parágrafo único | **Correção da versão 1:** o teste de que cancelar apaga a assinatura já existia (`billingService.test.js`). Faltava só o caso de falha do Asaas. | **Feito:** teste garantindo que falha do Asaas não marca o plano como cancelado | ~~Baixo~~ | **Resolvido** |
| 17 | ECA Digital: adolescentes podem agendar | Depende | Lei 15.211/2025 (vigente desde 17/03/2026); Decreto 12.880/2026, art. 19, § 2º; guia da ANPD (três critérios cumulativos) | A conclusão precisa ser registrada; a autoavaliação não vincula a ANPD. | Registrar a avaliação dos três critérios em `docs/compliance/` | **Baixo** | Parcial: `eca-digital.md` conclui, em caráter preliminar, que não se enquadra; falta validação do advogado |
| 20 | **Novo:** banco sem cópia de segurança | Obrigatório | LGPD, art. 46 (segurança contra perda), art. 39 (operador segue as instruções do controlador) | O plano atual do Supabase não inclui backup automático. Se o banco falhar ou alguém apagar dados por engano, a agenda e os clientes de todas as barbearias se perdem. Para os clientes finais, o NAVAL é operador e responde por isso perante os barbeiros. | Até contratar o plano: rotina diária de `pg_dump` a partir do servidor, criptografada, guardada no Brasil, com prazo de retenção e teste de restauração. A Política e o Anexo hoje dizem a verdade: não há backup automático | **Alto**: perda irreversível de dados de terceiros | Aberto (decisão e custo seus) |
| 18 | **Novo:** operar como pessoa física expõe seus dados e muda o enquadramento | Depende | Decreto 7.962/2013, art. 2º (CPF e endereço no site); CDC, art. 3º (pessoa física também é fornecedor); Res. CD/ANPD 2/2022 (pessoa natural pode ser agente de pequeno porte) | O CDC vale do mesmo jeito. Sua casa e seu CPF ficam públicos no rodapé, e as responsabilidades caem no seu patrimônio pessoal. | Decidir, com contador, entre publicar CPF e endereço residencial ou abrir MEI/empresa (com CNPJ, o art. 15 do Marco Civil passa a obrigar, e já está implementado). Endereço comercial ou virtual pode atender o art. 2º; confirmar com advogado | **Médio** | Aberto (decisão sua) |
| 19 | **Novo:** leis estaduais de cancelamento | Depende | Lei 11.134/2026 do RJ (opção de cancelar na primeira tela do atendimento eletrônico) e Lei 6.760/2024 do AM (botão de cancelar visível, sem ligação nem taxa); vendido no Brasil todo | Leis estaduais valem para clientes daquele estado. O NAVAL já cancela pelo painel, sem ligação nem multa. | Conferir o texto oficial das duas leis; deixar "Cancelar plano" visível na primeira tela de Assinatura (já está em Configurações → Assinatura) e citar o caminho nos Termos | **Baixo** | Aberto (conferir) |

**Pontos que já estão bons e devem ser mantidos**

- Isolamento entre barbearias por RLS, com suíte própria; as tabelas novas entraram nela (recusas, aceites, exclusão e exportação).
- Página de barbearia bloqueada não revela inadimplência (CDC, art. 42, *caput*).
- Cancelamento pelo painel, sem retenção (Decreto 7.962/2013, art. 4º, V).
- Nenhum analytics, pixel ou cookie de terceiros: dispensa banner de cookies hoje.
- Cartão digitado só no Asaas; CPF/CNPJ não fica no banco do NAVAL.
- Exportação e exclusão funcionam mesmo sem assinatura ativa: os direitos do titular não dependem de pagamento.

## Fase 1 entregue (branch `feat/compliance-fase-1`)

| Commit | O que faz | Achado |
|---|---|---|
| `588373d` test | Falha do Asaas ao apagar a assinatura não marca o plano como cancelado | 16 |
| `98cf026` feat(frontend) | Dica de privacidade nos campos de observação | 14 |
| `14ce497` feat | Frase fixa de parar de receber; API recusa aviso sem ela; histórico de recusas com quem e quando (migration `202612040002`) | 7 |
| `1c70be1` feat | Registro de acesso por 6 meses com porta de origem (volume Docker, Caddy e nginx) | 8 |
| `1581f58` feat | Excluir cliente, exportar dados e excluir conta, com cobrança cancelada antes (migration `202612040003`) | 5 |
| `01a9ff6` feat | Aceite versionado dos Termos e da Política, desligado até a fase 2 (migration `202612040004`) | 1 |

Verificação: backend 361 testes, frontend 236 testes, e2e 16, lint, build e suíte de RLS passando. As migrations também passaram no `verify_migrations.sql` local. **Nada foi aplicado no Supabase remoto.**

Para ir a produção:
1. Aplicar as migrations `202612040002` a `0004` (renumeradas depois do merge com o `master`) (ver `docs/deploy.md`, seção 2).
2. Adicionar `header_up X-Client-Port {remote_port}` no Caddy.
3. Testar a exclusão de conta num projeto de homologação, porque ela apaga o usuário em `auth.users`.

## Fase 2 entregue

| Commit | O que faz | Achados |
|---|---|---|
| `b1e8b0b` feat(frontend) | Minutas dos Termos, Anexo de Tratamento de Dados, Política e aviso do agendamento, em `apps/frontend/src/legal/*.md`, publicadas em `/termos`, `/termos/tratamento-de-dados`, `/privacidade` e `/privacidade/agendamento` com a faixa "Minuta em revisão" | 1, 2, 3, 6, 9 |
| `f9073cf` feat(frontend) | Aviso de privacidade em camadas no formulário de agendamento | 2, 7 |
| `214f0f4` feat(frontend) | Resumo do contrato antes de pagar; links legais no rodapé; identificação do fornecedor quando preenchida | 3, 10 |
| (este commit) docs | Inventário, plano de incidentes, legítimo interesse do aviso de retorno, ECA Digital e roteiro de publicação (`docs/compliance/README.md`) | 7, 13, 17 |

**O que as minutas não fazem sozinhas:**
- não entram em vigor enquanto as versões em `apps/backend/src/config/legal.js` forem `null`;
- trazem cerca de 30 marcadores `[PREENCHER: ...]` (`grep -rn PREENCHER apps/frontend/src/legal docs/compliance`);
- o e-mail de confirmação da contratação (achado 11) continua pendente, porque depende do serviço de e-mail.

## Plano das próximas fases

### Fase 1b: só código, já decidido
1. ~~**Reembolso em 7 dias** (achado 4)~~: feito. Falta testar no sandbox do Asaas, sobretudo o estorno de Pix com pouco saldo.
2. **"Cancelar plano" visível** já ao abrir a aba Assinatura (achado 19), se ainda não estiver.

### Fase 2: texto jurídico (minutas feitas; falta preencher e revisão de advogado)
1. Termos de Uso / contrato de assinatura (achados 1, 4, 10, 15, 19), com o foro no domicílio do consumidor (Marco Civil, art. 8º, parágrafo único, II; CDC, art. 101, I).
2. Anexo de tratamento de dados: barbeiro controlador, NAVAL operador, suboperadores e países (achados 5 e 6).
3. Política de Privacidade (achados 1, 6, 8, 9), contando o que o produto faz de verdade: registro de acesso por 186 dias, exportação, exclusão e o aceite registrado.
4. Aviso em camadas na página de agendamento (achados 2 e 7).
5. Rodapé com identificação e resumo do contrato antes de pagar (achados 3 e 10).
6. E-mail de confirmação da contratação (achado 11).
7. Documentos internos: inventário, plano de incidentes, avaliação do legítimo interesse do aviso de retorno, avaliação do ECA Digital (achados 7, 13, 17).
8. Publicar: páginas `/termos` e `/privacidade` e versões em `apps/backend/src/config/legal.js`.

### Fase 3: decisões suas ou de advogado
1. Pessoa física com CPF e endereço públicos, ou MEI/empresa (achado 18).
2. Região dos dados: manter nos EUA com cláusulas-padrão ou migrar para São Paulo (achado 6). Se decidir migrar, o passo a passo entra aqui, sem executar nada no banco de produção sem a sua autorização.
3. Teste grátis como oferta pública ou não (achado 15).
4. Prazos de retenção (achado 12).
5. Base legal do aviso de retorno (achado 7).
6. Encarregado: nomear ou usar a dispensa de pequeno porte mantendo o canal (achado 9).

## Perguntas em aberto

1. ~~Hospedagem~~ (respondida: banco em São Paulo, servidor no Brasil, e-mail pelo Resend). Servidor: **Hostinger** (Brasil).
2. **Teste grátis:** continua manual pelo admin ou vira oferta pública? Com ou sem cartão?
3. **Mensagens:** há plano de envio automático (API oficial do WhatsApp, SMS, e-mail)? Se houver, entram as regras do fornecedor (Meta) e o opt-in passa a ser exigido também por elas.
4. **Pessoa física:** aceita publicar CPF e endereço, ou prefere abrir MEI? Que endereço vai no rodapé?
5. **Retenção:** quanto tempo guardar a conta cancelada antes de apagar (sugestão: 30 dias para exportar)? E clientes sem atendimento há quanto tempo?
6. **Prova do aceite após a exclusão de conta:** hoje `legal_acceptances` é apagada com o usuário. Quer manter a prova por um prazo (ex.: 5 anos, exercício regular de direitos), sem os demais dados?

## Revisão jurídica

- **Termos, Política, anexo de dados e aviso do agendamento** antes de publicar.
- **Reembolso, suspensão por inadimplência e teste grátis:** cláusulas restritivas em contrato de adesão (CDC, arts. 49, 51 e 54).
- **Pessoa física x MEI:** publicidade de CPF e endereço, e responsabilidade patrimonial (achado 18). Também com contador.
- **Transferência internacional:** contratos do Supabase e do VPS com as cláusulas-padrão da ANPD (Res. 19/2024).
- **Leis estaduais de cancelamento** (achado 19) e enquadramento como pequeno porte e no ECA Digital.
- **Nota fiscal e tributos da assinatura:** com contador.

## Fontes conferidas (04/12/2026)

- [Decreto nº 7.962/2013](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2013/decreto/d7962.htm): arts. 2º, 4º e 5º.
- [LGPD, texto compilado](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm).
- CDC, arts. 42, 49 e 54: [edição do Ministério da Justiça](https://www.gov.br/mj/pt-br/assuntos/seus-direitos/consumidor/Anexos/cdc-portugues-2013.pdf) e [Procon-SP, 2026](https://www.procon.sp.gov.br/wp-content/uploads/2026/01/CDC-2026-site.pdf). O texto compilado do Planalto recusou acesso automatizado; conferir lá ao redigir.
- [Marco Civil da Internet](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l12965.htm), art. 15; [Decreto nº 12.975/2026](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d12975.htm) e [Decreto nº 8.771/2016](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2016/decreto/d8771.htm) (art. 15-A, porta lógica).
- [Res. CD/ANPD nº 2/2022](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-2-de-27-de-janeiro-de-2022): pequeno porte, prazo em dobro, dispensa de encarregado com canal. Alterada pela Res. 15/2024; conferir o texto consolidado, inclusive se o prazo em dobro vale para incidentes.
- [Res. CD/ANPD nº 15/2024](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-aprova-o-regulamento-de-comunicacao-de-incidente-de-seguranca) e [página de comunicação de incidentes](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis).
- [Res. CD/ANPD nº 18/2024](https://bibliotecadigital.mj.gov.br/handle/1/13151?locale=pt_BR) (encarregado).
- [Res. CD/ANPD nº 19/2024](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-19-de-23-de-agosto-de-2024) e [página de transferência internacional](https://www.gov.br/anpd/pt-br/assuntos/assuntos-internacionais/transferencia-internacional-de-dados).
- [Lei nº 15.352/2026](https://www.gov.br/planalto/pt-br/acompanhe-o-planalto/noticias/2026/02/presidente-lula-sanciona-lei-que-cria-a-agencia-nacional-de-protecao-de-dados) (ANPD agência); [ECA Digital vigente em 17/03/2026](https://www.gov.br/mj/pt-br/assuntos/noticias/sancionado-projeto-que-fortalece-a-anpd-e-fixa-inicio-da-vigencia-do-eca-digital); [guia da ANPD sobre o escopo do ECA Digital](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-publica-guia-que-esclarece-quem-deve-cumprir-e-quais-sao-as-responsabilidades-das-plataformas-na-protecao-de-criancas-e-adolescentes).
- [Agenda Regulatória da ANPD](https://www.gov.br/anpd/pt-br/assuntos/regulacao/agenda-regulatoria-1): regulamento de direitos dos titulares ainda em elaboração.
- Cancelamento de assinatura:
  - [Lei 11.134/2026 do RJ (notícia da Alerj)](https://www.alerj.rj.gov.br/Visualizar/Noticia/83453);
  - [Lei 6.760/2024 do AM](https://legisla.imprensaoficial.am.gov.br/diario_am/12/2024/1/11062);
  - projetos federais ainda em tramitação, que **não obrigam hoje**: [PL 4734/2024](https://www.camara.leg.br/noticias/1137972-projeto-busca-simplificar-cancelamento-de-contratos-de-renovacao-automatica/), [PL 5453/2025](https://www.camara.leg.br/proposicoesWeb/prop_mostrarintegra?codteor=3032277&filename=PL+5453/2025) e [PL 1470/2026](https://www.camara.leg.br/proposicoesWeb/prop_mostrarintegra?codteor=3106504&filename=PL+1470%2F2026).
- [Lei nº 15.487/2026](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/lei/l15487.htm): trata de violência sexual contra crianças; conferida e **sem efeito no NAVAL**.
