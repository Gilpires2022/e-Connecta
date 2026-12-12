# Superhuman — Visão geral

| Campo                  | Registo                                                                                                                                       |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Produto**            | Superhuman Mail (cliente de e-mail comercial, código fechado)                                                                                 |
| **Versão/Data**        | Versão pública consultada em 2026-10-14 (site, centro de ajuda e blog oficiais)                                                               |
| **Fonte**              | Apenas fontes públicas oficiais. Ver lista no fim deste ficheiro                                                                              |
| **Objetivo analisado** | Fluxo rápido de e-mail: atalhos, paleta de comandos, Split Inbox, snooze, follow-up, envio agendado, IA, read statuses e bloqueio de tracking |
| **Fluxos observados**  | Ver [user-flows.md](user-flows.md)                                                                                                            |
| **Funcionalidades**    | Ver [feature-matrix.md](feature-matrix.md)                                                                                                    |
| **Responsável**        | Claude (pesquisa documental), revisão por Gilberto                                                                                            |

## Resumo

O Superhuman posiciona-se como "o cliente de e-mail mais rápido" para quem recebe muito e-mail de trabalho. A proposta assenta em três ideias:

1. **Tudo pelo teclado.** Cada ação tem atalho, e a paleta de comandos (Cmd/Ctrl+K) aceita linguagem natural e mostra o atalho de cada ação para o utilizador o aprender.
2. **Caixa de entrada como lista de ações.** As Split Inboxes separam o que ainda exige ação (Importante, VIP, Equipa, Notícias, Calendário...). Não são pastas: o centro de ajuda recomenda no máximo sete.
3. **Não deixar nada cair.** Remind Me (snooze), lembretes de follow-up quando não há resposta, envio agendado e read statuses.

Por cima disto há uma camada de IA (escrever, resumir, respostas instantâneas, perguntas sobre a caixa) que, segundo a documentação, só se ativa por opção do utilizador e é "tudo ou nada".

## Pontos fortes

- Aprendizagem progressiva de atalhos: tooltip com atalho, sugestão do atalho depois de uma ação feita com o rato, lista completa na paleta.
- Split Inbox com divisões pré-definidas e configuráveis, contadores por divisão e navegação com Tab/Shift+Tab.
- Ciclo completo de "não esquecer": snooze, follow-up automático, envio agendado.
- Documentação clara sobre tratamento de dados da IA (retenção de 90 dias para resumos e respostas instantâneas, sem treino com dados do cliente, segundo o próprio fornecedor).
- Bloqueio de pixels de tracking disponível ao utilizador.

## Limitações (relevantes para o e-Connecta)

- **Só Gmail e Outlook.** O site diz "Built for teams that use Gmail or Outlook" e não menciona IMAP. As contas Grupo Lampreia e Biosphere (IMAP/SMTP) ficariam de fora. Esta é a lacuna principal que o e-Connecta cobre.
- Sem tarefas, projetos nem arquivo em OneDrive: o foco é exclusivamente e-mail (com calendário leve).
- IA não granular: não é possível ativar só algumas funções.
- Read statuses usam rastreio de aberturas, com implicações de RGPD não tratadas no artigo de ajuda.
- Preços não publicados na página de produto consultada.

## Ideias adaptáveis (resumo)

Paleta de comandos com descoberta de atalhos, divisões da caixa orientadas a ação, follow-up automático, snooze, envio agendado com anulação, snippets, IA opcional e granular. O detalhe e a decisão estão em [connecta-decisions.md](connecta-decisions.md).

## Fontes consultadas (2026-10-14)

- Shortcuts and Cmd+K: https://help.superhuman.com/article/478-superhuman-command
- Superhuman AI: https://help.superhuman.com/article/519-ai
- Default Split Inbox: https://help.superhuman.com/hc/en-us/articles/38458392810643
- Read Statuses: https://help.superhuman.com/article/509-read-statuses
- Página de produto: https://superhuman.com/mail
- Blog, "the fastest email experience ever made" (2022-07-21): https://blog.superhuman.com/the-fastest-email-experience-ever-made/
