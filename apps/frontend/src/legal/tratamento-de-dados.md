# Anexo de Tratamento de Dados

Este Anexo faz parte dos [Termos de Uso](/termos). Ele explica como o NAVAL cuida dos dados dos seus clientes, que ficam no NAVAL enquanto você usa o sistema.

## 1. Quem é quem

- **Você, barbeiro ou barbearia, é o controlador.** Decide para que os dados dos seus clientes servem: agendar, atender, registrar o histórico e chamar para voltar.
- **O NAVAL é o operador.** Trata esses dados em seu nome, só para prestar o serviço, e segue as suas instruções (LGPD, art. 39).

## 2. Que dados são tratados

- Nome e telefone do cliente.
- Horários agendados, serviço escolhido e situação do agendamento (confirmado, cancelado ou não compareceu).
- Pagamentos e anotações que você registrar.
- Avisos de retorno enviados e o registro de quem pediu para não receber esses avisos.

## 3. Para que o NAVAL pode usar esses dados

Somente para:

- mostrar a sua agenda e a sua lista de clientes;
- receber agendamentos pela sua página e evitar horários em conflito;
- calcular indicadores do seu painel, como faturamento e clientes que estão demorando para voltar;
- manter o sistema funcionando e seguro, por exemplo com backups e investigação de falhas.

O NAVAL **não** usa esses dados para fins próprios: não vende, não aluga, não usa em marketing do NAVAL, não treina inteligência artificial e não cruza com dados de outras barbearias. Se isso mudar, avisaremos antes e nada será feito sem base legal própria e sem informar você e os seus clientes.

## 4. Confidencialidade e acesso

- Cada barbearia só enxerga os próprios dados. O isolamento é feito no banco de dados, e não só na tela.
- Só acessam os dados, quando necessário para manter o serviço, as pessoas responsáveis pelo NAVAL, sob dever de sigilo.

## 5. Fornecedores (suboperadores) e países

| Fornecedor | Para quê | Onde os dados ficam |
|---|---|---|
| Supabase | Banco de dados e login | Brasil (São Paulo) |
| [PREENCHER: nome do provedor de hospedagem] | Servidor onde o NAVAL roda e onde ficam os registros de acesso | Brasil |
| Resend | Aviso por e-mail ao barbeiro de cada agendamento feito pela página (nome e telefone do cliente, serviço e horário), quando o barbeiro deixa o aviso ligado | Estados Unidos |
| Asaas | Cobrança da assinatura (só dados do barbeiro, não dos clientes) | Brasil |

O banco de dados e o servidor ficam no Brasil. O único fornecedor que trata dados fora do Brasil é o **Resend** (Estados Unidos), e só nos e-mails de aviso de agendamento. Isso é uma transferência internacional de dados, feita com as garantias exigidas pela LGPD (arts. 33 a 36) e pela Resolução CD/ANPD 19/2024. [PREENCHER: mecanismo usado com o Resend, por exemplo as cláusulas-padrão contratuais da ANPD; confirmar com advogado]

Se trocarmos ou incluirmos um fornecedor que trate dados dos seus clientes, atualizaremos esta lista e avisaremos você.

## 6. Segurança

- Conexão criptografada (HTTPS) entre o navegador e o NAVAL.
- Isolamento por barbearia no banco de dados e acesso ao painel só com login e senha.
- Registros de acesso guardados por 6 meses, em ambiente restrito, e apagados depois.
- [PREENCHER: cópias de segurança. Hoje o plano do banco de dados não inclui backup automático; descrever aqui a rotina de backup quando ela existir]

## 7. Incidentes de segurança

Se acontecer um incidente de segurança com os dados dos seus clientes, o NAVAL avisa você **assim que tiver conhecimento**, com as informações disponíveis: o que aconteceu, que dados foram afetados, quantos clientes e o que já foi feito. Assim você consegue cumprir o seu prazo de comunicação à ANPD e aos clientes (3 dias úteis, Resolução CD/ANPD 15/2024). Na prática, o NAVAL ajuda a preparar essa comunicação.

## 8. Pedidos dos seus clientes

Os seus clientes podem pedir acesso, correção ou exclusão dos dados deles. Para você atender esses pedidos, o NAVAL oferece:

- **Excluir cliente:** apaga nome, telefone, avisos e preferências. Os atendimentos e pagamentos continuam no histórico como "Cliente removido".
- **Editar cliente:** corrige nome e telefone.
- **Não enviar avisos a este cliente:** registra quem pediu para parar e quando.
- **Baixar meus dados:** gera uma cópia de tudo, inclusive para entregar a um cliente o que é dele.

Se um cliente procurar o NAVAL diretamente, encaminharemos o pedido a você e ajudaremos no que for preciso.

## 9. Fim do contrato

Você pode baixar os dados e excluir a conta a qualquer momento (Termos, item 12). Com a exclusão, o NAVAL apaga os dados dos seus clientes, ressalvados os registros de acesso, guardados por 6 meses por exigência legal.

## 10. Contato

Dúvidas sobre os dados: {{fornecedor.emailPrivacidade}}.
