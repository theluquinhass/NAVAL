# Cancelar agendamento pelo painel

## Problema
Quando um cliente marca na data ou no horário errado e pede pelo WhatsApp para desfazer, o dono da barbearia não tem como cancelar o agendamento no painel. O agendamento fica preso na agenda como confirmado: ocupa um horário que deveria estar livre (inclusive no link público) e deixa a agenda diferente da realidade. A única ação disponível, "Faltou", só funciona depois do horário e registra uma falta que não aconteceu, sujando o histórico do cliente.

## Evidência
- O sistema já reconhece o status "Cancelado": a Agenda exibe e o banco aceita, mas nenhuma ação do painel leva a ele. Isso foi observado no produto atual.
- O NAVAL acabou de entrar em produção. Pedidos de remarcação são rotina em barbearia.
- Hipótese a validar com os primeiros clientes reais (entrevistas e pedidos de suporte). Ainda não há relato registrado de cliente.

## Usuários
- **Principal:** o dono ou atendente da barbearia que cuida da agenda no painel. A necessidade surge quando o cliente avisa (normalmente por WhatsApp) que quer desmarcar ou remarcar.
- **Não é para:** o cliente final. Ele não cancela sozinho pelo link público neste escopo.

## Hipótese
Acreditamos que **permitir ao dono cancelar um agendamento direto na Agenda** vai **liberar o horário na hora e manter a agenda fiel à realidade** para **donos e atendentes de barbearia**.
Saberemos que acertamos quando **nenhum dono precisar pedir ao suporte para apagar ou corrigir um agendamento** e **horários cancelados voltarem a ser agendados**.

## Métricas de sucesso
| Métrica | Meta | Como medir |
|---|---|---|
| Pedidos ao suporte para remover ou corrigir agendamento | 0 após o lançamento | Canal de suporte e WhatsApp do NAVAL |
| Agendamentos cancelados por semana, por barbearia ativa | Ainda não definida; primeiro observar a linha de base por 30 dias | Consulta aos agendamentos com status cancelado |
| Horários cancelados que foram ocupados de novo | Ainda não definida; validar via consulta após 30 dias | Novo agendamento no mesmo horário e com o mesmo profissional depois do cancelamento |
| Uso indevido de "Faltou" para desmarcar | Queda frente ao período anterior | Faltas marcadas em agendamentos que foram refeitos para o mesmo cliente |

## Escopo
**MVP**
- Ação "Cancelar agendamento" no detalhe do agendamento, na Agenda, com confirmação antes de executar.
- Disponível para agendamentos confirmados que ainda não aconteceram.
- Ao cancelar, o horário fica livre imediatamente, no painel e no link público de agendamento.
- O agendamento cancelado continua visível no histórico com o selo "Cancelado". Nada é apagado.
- Remarcar = cancelar o agendamento errado e criar um novo pelo fluxo de agendamento que já existe.
- O backend valida a regra; o botão não é a única proteção.

**Fora do escopo**
- Cancelamento pelo próprio cliente no link público: exige identificar o cliente com segurança, o que é outro problema.
- Remarcar em um passo só (mover o agendamento para outra data): cancelar e recriar já resolve. Avaliar depois, conforme o uso.
- Aviso automático ao cliente por WhatsApp ou e-mail: não há infraestrutura de envio hoje.
- Motivo do cancelamento: não é necessário para validar a hipótese.
- Desfazer o cancelamento: fica pendente, ver perguntas em aberto.

## Marcos de entrega
| # | Marco | Resultado | Status | Plano |
|---|---|---|---|---|
| 1 | Cancelar pela Agenda | O dono cancela um agendamento futuro e o horário volta a ficar livre para novos agendamentos | complete | plano aprovado em 2026-12-02 |
| 2 | Remarcação fluida | Depois de cancelar, o dono consegue criar o novo agendamento sem sair da Agenda | complete | botão "Remarcar" abre o novo agendamento preenchido |

## Perguntas em aberto
- [x] **Agendamento com pagamento registrado:** decidido em 2026-12-02 — bloqueia enquanto houver saldo pago (pagamentos menos estornos); o dono estorna no Financeiro antes.
- [x] **Agendamento já passado do horário:** decidido — só antes do horário; depois disso vale "Marcar falta".
- [x] **Desfazer cancelamento:** decidido — entra no MVP, só antes do horário e se o horário continuar livre (senão, aviso de conflito).
- [x] **Indicadores:** verificado — contador da Agenda, horários ocupados do link público e aviso de retorno já consideram só agendamentos confirmados.

## Riscos
| Risco | Probabilidade | Impacto | Mitigação |
|---|---|---|---|
| Cancelamento por engano (clique errado) | Média | Médio: o cliente perde o horário sem saber | Confirmação explícita antes de cancelar; avaliar desfazer |
| Cancelar um agendamento já pago e o financeiro ficar inconsistente | Média | Alto | Regra definida na pergunta em aberto sobre pagamento, aplicada no backend |
| O cliente não fica sabendo do cancelamento | Alta | Baixo: o pedido partiu dele | O dono avisa pelo próprio WhatsApp; aviso automático fica para depois |
| Horário liberado ser ocupado por outro cliente antes da remarcação | Baixa | Baixo | Comportamento esperado; o dono remarca logo em seguida |

---
*Status: IMPLEMENTADO (marcos 1 e 2) em 2026-12-02; aguardando commit e deploy.*
