# Conformidade jurídica do NAVAL

> Material elaborado com apoio de IA. Não é parecer jurídico. Tudo passa por advogado antes de publicar.

| Arquivo | O que é |
|---|---|
| [diagnostico.md](diagnostico.md) | Diagnóstico: achados, fases, perguntas em aberto e fontes |
| [inventario.md](inventario.md) | Registro das operações de tratamento (LGPD, art. 37) |
| [incidentes.md](incidentes.md) | Plano de resposta e registro de incidentes (Res. CD/ANPD 15/2024) |
| [legitimo-interesse-aviso-retorno.md](legitimo-interesse-aviso-retorno.md) | Avaliação do legítimo interesse do aviso de retorno (LGPD, art. 10) |
| [eca-digital.md](eca-digital.md) | Avaliação de acesso provável do ECA Digital |

Os textos públicos ficam no frontend, em `apps/frontend/src/legal/`. É de lá que o advogado revisa e é o mesmo arquivo que vira a página:

| Página | Arquivo |
|---|---|
| `/termos` | `termos.md` |
| `/termos/tratamento-de-dados` | `tratamento-de-dados.md` |
| `/privacidade` | `privacidade.md` |
| `/privacidade/agendamento` | `aviso-agendamento.md` |

Os dados do fornecedor (nome, CPF, endereço, e-mails) ficam só em `apps/frontend/src/legal/entity.js` e entram nos textos pelos marcadores `{{fornecedor.*}}`.

## Como publicar uma versão

1. Preencher `apps/frontend/src/legal/entity.js`. Com tudo preenchido, o rodapé passa a mostrar a identificação do fornecedor (Decreto 7.962/2013, art. 2º).
2. Resolver todos os `[PREENCHER: ...]` dos textos. Para listar: `grep -rn "PREENCHER" apps/frontend/src/legal`.
3. Revisão do advogado.
4. **Congelar a versão** (em `apps/frontend`), usando como versão a data em que ela passa a valer:
   ```bash
   npm run legal:snapshot -- terms 2026-12-15     # Termos + Anexo de Tratamento de Dados
   npm run legal:snapshot -- privacy 2026-12-15   # Política + aviso do agendamento
   ```
   O script recusa texto com `[PREENCHER]` e nunca sobrescreve uma versão que já existe. As cópias ficam em `apps/frontend/src/legal/versoes/`, já com os seus dados daquele dia, e o hash de cada uma vai para `manifest.json`. Um teste falha se alguém editar uma versão arquivada.
5. Definir a mesma versão em `apps/backend/src/config/legal.js` (ex.: `terms: '2026-12-15'`). Um teste falha se a versão não tiver cópia arquivada. A partir daí:
   - as páginas deixam de mostrar "Minuta em revisão" e mostram a versão em vigor;
   - todo barbeiro vê a tela de aceite na próxima visita, e o aceite fica em `legal_acceptances`;
   - cada versão fica para sempre em `/termos/versoes/2026-12-15` (e `/termos/tratamento-de-dados/versoes/...`, `/privacidade/versoes/...`, `/privacidade/agendamento/versoes/...`), com a lista de versões no fim de cada documento;
   - o e-mail de confirmação da assinatura aponta para essa cópia congelada.
6. Mudança relevante depois:
   - avisar os barbeiros com a antecedência prevista nos Termos;
   - editar o texto atual e congelar uma versão nova com outra data;
   - trocar a versão no backend, o que pede novo aceite.

   As versões antigas continuam disponíveis.
