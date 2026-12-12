# ClickUp — Visão geral

| Campo                  | Registo                                                                                                                                                                                                                                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Produto**            | ClickUp (Mango Technologies, Inc.), plataforma de gestão de trabalho: tarefas, projetos, vistas, dashboards, docs, chat e IA                                                                                                                                                                                                                |
| **Versão/Data**        | App desktop Windows **3.5.402** (manifesto winget publicado a 29/10/2026). A app desktop é um invólucro da plataforma web, que está na geração **ClickUp 4.0** (notas de versão 4.09, 17/10/2026; o 3.0 foi retirado a 27/03/2026). As funções analisadas são as da plataforma 4.0 tal como a 3.5.402 a apresenta. Consultado em 2026-10-29 |
| **Fonte**              | Centro de ajuda oficial (help.clickup.com), página de novidades e notas de versão, documentação da API pública, Termos de Serviço, winget-pkgs, Wikipédia, Capterra. Lista no fim                                                                                                                                                           |
| **Objetivo analisado** | Hierarquia, tarefas, estados, campos, recorrência, dependências, vistas, dashboards, e-mail ligado a tarefas, automações, app desktop e offline (secção 13: "tarefas, dashboards e vistas")                                                                                                                                                 |
| **Fluxos observados**  | Ver [user-flows.md](user-flows.md)                                                                                                                                                                                                                                                                                                          |
| **Funcionalidades**    | Ver [feature-matrix.md](feature-matrix.md)                                                                                                                                                                                                                                                                                                  |
| **Decisões**           | Ver [connecta-decisions.md](connecta-decisions.md)                                                                                                                                                                                                                                                                                          |
| **Responsável**        | Claude (pesquisa documental), revisão por Gilberto                                                                                                                                                                                                                                                                                          |

## Nota sobre a versão 3.5.402

O número 3.5.402 é a versão da **aplicação desktop** (Windows, também macOS e Linux), não da plataforma. A app desktop v3+ atualiza-se sozinha e acrescenta à web: atalhos globais (criar tarefa `Ctrl+E`, barra de comandos IA `Ctrl+J`, histórico da área de transferência `Shift+Ctrl+C`), notificações do sistema, arranque com o sistema e abertura de links ClickUp na app. O manifesto winget não traz notas de versão, por isso não há alterações específicas da 3.5.402 a registar.

## Resumo

O ClickUp é a referência mais completa (e mais pesada) do mercado em gestão de tarefas configurável. Organiza o trabalho numa hierarquia **Workspace → Espaço → Pasta (opcional) → Lista → Tarefa → Subtarefa**, com estados próprios por local, campos personalizados, tipos de tarefa, dependências, recorrência muito detalhada e mais de 15 vistas sobre os mesmos dados. Em 2026 o foco do produto passou para IA (Brain², Super Agents, AI Notetaker).

Para o e-Connecta interessa como **catálogo de funções de tarefas e projetos**, para decidir o que entra no MVP, o que fica para depois e o que se rejeita para manter o produto simples para um utilizador com cinco contas de e-mail.

## Pontos fortes

- Hierarquia clara e flexível; vistas aplicáveis a qualquer nível (Espaço, Pasta, Lista, "Everything").
- Estados personalizáveis por local, agrupados em categorias (não iniciado, ativo, feito, fechado).
- Recorrência rica: por agenda, ao concluir, X dias depois; criar nova tarefa ou reaproveitar; escolha do que se copia.
- Dependências "bloqueia / à espera de", com aviso ao fechar e reagendamento automático em cadeia.
- E-mail dentro da tarefa (enviar, receber respostas no histórico) e criação de tarefas por e-mail para um endereço da lista.
- Dashboards configuráveis por widgets; vistas Gantt com linhas de base, Workload e Calendário.
- API pública documentada (REST v2, OAuth, webhooks), útil para importação futura.

## Limitações (relevantes para o e-Connecta)

- **Complexidade**: dezenas de "ClickApps" a ligar e desligar; as avaliações públicas citam curva de aprendizagem elevada.
- **Desempenho**: lentidão e bloqueios em projetos grandes são a queixa mais frequente em avaliações (Capterra: 78 % das menções a desempenho são negativas).
- **E-mail é acessório**: 1 conta no plano Free, 2 no Business, contas extra pagas; não é um cliente de e-mail. Mudar o assunto da resposta corta a ligação à tarefa. Anexos por e-mail-para-lista limitados a 10 MB.
- **Offline fraco**: só criar tarefas e lembretes e ver tarefas já abertas; não edita nem cria subtarefas.
- Funções importantes presas a planos caros (assinaturas e modelos de e-mail, sincronização de datas pai/subtarefas, baselines Gantt).

## Fontes consultadas (2026-10-29)

- winget-pkgs, ClickUp 3.5.402: https://github.com/microsoft/winget-pkgs/pull/464410
- Novidades 2026: https://clickup.com/learn/topic/project-management/tools/clickup/news/
- Notas de versão agregadas (4.02 a 4.09): https://releasebot.io/updates/clickup
- Hierarquia: https://help.clickup.com/hc/en-us/articles/13856392825367-Intro-to-the-Hierarchy
- Vistas: https://help.clickup.com/hc/en-us/articles/6329880717719
- Recorrência: https://help.clickup.com/hc/en-us/articles/6309885016471-Recurring-Tasks
- Dependências: https://help.clickup.com/hc/en-us/articles/6309155073303-Dependency-Relationships
- E-mail no ClickUp: https://help.clickup.com/hc/en-us/articles/6303747270807-Use-Email-in-ClickUp
- Tarefas e comentários por e-mail: https://help.clickup.com/hc/en-us/articles/6309707288599
- App desktop: https://help.clickup.com/hc/en-us/articles/6311884486423-Use-the-ClickUp-desktop-app
- Modo offline: https://help.clickup.com/hc/en-us/articles/6308895791127
- Limites da API: https://developer.clickup.com/docs/rate-limits
- Termos de Serviço: https://clickup.com/terms
- Wikipédia: https://en.wikipedia.org/wiki/ClickUp
- Capterra (avaliações): https://www.capterra.com/p/158833/ClickUp
