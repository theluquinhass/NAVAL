# Plano de resposta a incidentes de segurança

> Base: LGPD, arts. 46 a 48; Resolução CD/ANPD 15/2024. Minuta elaborada com apoio de IA; revisar com advogado. **Em incidente real, acione o advogado logo no início: os prazos contam a partir do conhecimento.**

## O que é incidente

Qualquer evento que comprometa a confidencialidade, a integridade ou a disponibilidade de dados pessoais. Exemplos no NAVAL: vazamento da chave `service_role` ou do `.env`, acesso de um barbeiro aos dados de outro, banco exposto, registros de acesso copiados, conta de admin invadida, perda de dados sem backup.

## Passo a passo

1. **Conter (imediato).** Trocar as chaves vazadas (Supabase, Asaas, webhook), derrubar o acesso indevido, tirar do ar a parte afetada se preciso.
2. **Registrar (no mesmo dia).** Abrir o registro abaixo com a **data e a hora do conhecimento**. É dele que contam os prazos.
3. **Avaliar o risco.** O incidente pode causar risco ou dano relevante aos titulares? Pela Res. 15/2024 (art. 5º), pesa se envolve dados sensíveis, de crianças ou adolescentes, de idosos, financeiros ou de autenticação, ou se é em larga escala. Na dúvida, trate como relevante e consulte o advogado.
4. **Avisar os barbeiros afetados** (o NAVAL é operador dos dados dos clientes deles) assim que confirmar, com: o que aconteceu, quais dados, quantos clientes, o que já foi feito e o que eles devem fazer. Use o modelo abaixo.
5. **Comunicar a ANPD e os titulares, se o risco for relevante**, em **3 dias úteis** contados do conhecimento (Res. 15/2024, arts. 6º e 9º). Agente de pequeno porte: [PREENCHER: confirmar no texto consolidado da Res. 2/2022 se há prazo em dobro para incidentes]. A ANPD recebe a comunicação pelo [canal de comunicação de incidentes](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis). Os dados dos barbeiros (conta, cobrança, acesso) são do NAVAL como controlador, então o NAVAL comunica. Os dados dos clientes finais são dos barbeiros, então o NAVAL prepara a comunicação para eles.
6. **Complementar** as informações em até 20 dias úteis, se preciso (art. 6º, § 3º).
7. **Corrigir a causa** e registrar a lição aprendida.

## Contatos

| Papel | Nome | Contato |
|---|---|---|
| Responsável pelo NAVAL | [PREENCHER] | [PREENCHER] |
| Advogado | [PREENCHER] | [PREENCHER] |
| Suporte Supabase | — | painel do Supabase → Support |
| Suporte Asaas | — | [PREENCHER] |

## Registro de incidentes (guardar por no mínimo 5 anos, Res. 15/2024, art. 10)

Registre **todos** os incidentes, mesmo os não comunicados.

| Data e hora do conhecimento | Descrição | Dados e titulares afetados (quantidade) | Risco relevante? Por quê | Medidas | Comunicado à ANPD e titulares? Quando |
|---|---|---|---|---|---|
| | | | | | |

## Modelo de aviso ao barbeiro

> Assunto: Incidente de segurança no NAVAL. Leia com atenção.
>
> Olá, {nome}. Em {data}, identificamos {o que aconteceu}. Foram afetados {dados} de {quantidade} clientes da sua barbearia. Já fizemos {medidas}.
>
> Como você é o responsável pelos dados dos seus clientes, talvez precise comunicar a ANPD e os clientes em até 3 dias úteis. Preparamos um texto pronto para isso e podemos fazer a comunicação junto com você. Responda este e-mail ou fale com a gente no WhatsApp {contato}.
