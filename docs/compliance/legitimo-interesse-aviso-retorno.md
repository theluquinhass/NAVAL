# Avaliação de legítimo interesse: aviso de retorno

> LGPD, art. 7º, IX, e art. 10. Minuta elaborada com apoio de IA; revisar com advogado. O controlador é cada barbeiro; o NAVAL documenta a avaliação porque entrega o recurso configurado por padrão.

## 1. Finalidade

O barbeiro manda uma mensagem pelo WhatsApp a um cliente que não volta há mais tempo que o prazo escolhido (padrão: 30 dias), convidando para um novo horário. É uma comunicação de marketing do próprio barbeiro, diferente do agendamento.

## 2. Teste de finalidade legítima

- Interesse do barbeiro: manter a clientela, que é o centro da atividade dele. É legítimo, concreto e lícito.
- Existe uma situação concreta (art. 10, I): relação de atendimento anterior e prestação de serviço que beneficia o titular.

## 3. Teste de necessidade

- Usa só dados que o barbeiro já tem: primeiro nome, telefone, data do último atendimento.
- Não usa dados sensíveis nem cria perfil de comportamento além de "dias desde o último atendimento".
- O envio é manual, um a um, pelo WhatsApp do próprio barbeiro. Não há envio em massa nem automático.

## 4. Balanceamento e expectativa do titular

- Um cliente de barbearia espera razoavelmente que o barbeiro o chame para voltar. É prática comum no setor.
- O titular é informado: o [aviso do agendamento](/privacidade/agendamento) e a frase no formulário mencionam o aviso de retorno e como parar.
- **Saída fácil (art. 10, § 2º):** toda mensagem termina com a frase fixa "Se não quiser mais receber avisos, é só responder esta mensagem.", que o barbeiro não consegue apagar. A API recusa registrar aviso sem ela.
- **Respeito à recusa:** o barbeiro marca "Não enviar avisos a este cliente". O cliente sai da fila e a API bloqueia o envio. A recusa fica registrada com data e autor (`customer_opt_out_events`).
- **Frequência limitada:** depois de um aviso, o cliente sai da fila por 7 dias; avisar de novo antes disso pede confirmação.

## 5. Salvaguardas e transparência

- Registro de cada aviso enviado (`customer_reminders`) e de cada recusa.
- O barbeiro pode excluir o cliente a qualquer momento, o que apaga avisos e recusas.
- Envio pela API oficial do WhatsApp **não** está implementado. Se for implementado, as regras da Meta (opt-in) passam a valer como regra do fornecedor, e esta avaliação precisa ser refeita.

## 6. Conclusão

O legítimo interesse do barbeiro é uma base adequada para o aviso de retorno, desde que mantidas as salvaguardas acima. [PREENCHER: validação do advogado e data]

Revisar esta avaliação se mudar: o envio (automático ou em massa), o conteúdo (promoções com desconto, por exemplo) ou os dados usados.
