---
description: Manutenção diária do NAVAL com 3 agentes — Leitor e Pesquisador em paralelo, depois o Desenvolvedor corrige numa branch própria.
---

Rode a manutenção diária do NAVAL. Data de hoje: use `date +%F`.

1. **Em paralelo**, na mesma resposta, chame dois agentes e espere os dois terminarem:
   - `naval-leitor` — "Faça a leitura diária do NAVAL de hoje (<data>)."
   - `naval-pesquisador` — "Faça a pesquisa diária de problemas do NAVAL de hoje (<data>)."
2. Depois, chame `naval-desenvolvedor` passando **o texto completo** dos dois relatórios no prompt:
   "Relatório do Leitor:\n<...>\n\nRelatório do Pesquisador:\n<...>\n\nEscolha e corrija os itens de hoje (<data>)."
3. Junte os três relatórios num único arquivo `.claude/reviews/manutencao-<data>.md` com um resumo no topo:
   - status geral (🟢 tudo ok / 🟡 corrigido, revisar branch / 🔴 algo quebrado que precisa de você);
   - branch criada (se houver) e o que precisa de decisão humana.
4. Termine mostrando só esse resumo (5–10 linhas) e o caminho do arquivo.

Não faça push, merge, deploy nem aplique migrations remotas — isso fica para o dono do projeto revisar. Foco extra pedido pelo usuário (opcional): $ARGUMENTS
