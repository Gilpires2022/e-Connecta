# ClickUp — Decisões e-Connecta

Estado: **aceite** (29/10/2026, aprovado pelo Gilberto) e aplicado no documento geral v1.3, secções 7, 14 e 15.

## Cobertura atual

- **Já previsto no e-Connecta (v1.2):** espaços, projetos, listas, tarefas e subtarefas; checklists; etiquetas, prioridades, estados e prazos; responsáveis; recorrência; dependências; comentários e anexos; ligação a e-mails, contactos, documentos e eventos; vistas Lista, Kanban e Calendário; dashboard diário; linha temporal numa fase posterior; criar tarefa a partir de e-mail; pesquisa global; paleta de comandos e atalhos.
- **Previsto mas pouco detalhado:** estados (sem fluxo por projeto), recorrência (sem modos), dashboard (sem conteúdo definido), lembretes, ligação tarefa↔e-mail (sem regras de conversa).
- **Ausente:** campos personalizados, tipos de tarefa/marcos, tarefa em várias listas, modelos, automações, registo de tempo, vistas Tabela e guardadas, enviar e-mail a partir da tarefa, e-mail-para-lista, reagendamento de dependências, offline para tarefas, importação.

## Decisões propostas

| # | Ideia observada | Decisão e-Connecta | Backlog / fase |
|---|---|---|---|
| C1 | Hierarquia Workspace → Espaço → Pasta → Lista → Tarefa | **Adaptar**: Espaço (área: Pessoal, Mestrado, Grupo Lampreia/HST, Biosphere) → Projeto (opcional) → Lista → Tarefa → Subtarefa. Sem subpastas | Tarefas (MVP) |
| C2 | Estados por local, em categorias | **Adotar**: estados configuráveis por projeto, cada um numa de 4 categorias fixas (Por fazer, Em curso, Concluído, Cancelado). Kanban agrupa por estado; "concluído" decide-se pela categoria | Tarefas (MVP) |
| C3 | Recorrência por agenda / ao concluir / X dias depois | **Adotar** os três modos, gravados como RRULE (RFC 5545) para o Calendário e CalDAV futuro. Nova instância por defeito; copia descrição, etiquetas, checklist (desmarcada) e subtarefas | Tarefas (MVP) |
| C4 | Dependências bloqueia / à espera de + aviso | **Adotar** com aviso ao concluir tarefa bloqueada. O reagendamento em cadeia fica Fase 2 e **propõe** novas datas em vez de as mudar sozinho | MVP / Fase 2 |
| C5 | E-mail dentro da tarefa, ligado pelo assunto | **Melhorar**: o e-mail é nativo. A tarefa guarda a ligação à conversa por `Message-ID`/`References` (não pelo assunto), mostra as novas respostas no histórico e permite responder a partir da tarefa com a conta e assinatura corretas (secção 6) | Tarefas + E-mail (MVP) |
| C6 | Criar tarefa enviando para um endereço da lista | **Adaptar**: em vez de endereços novos, regras sobre as 5 contas ("e-mails de X ou com etiqueta Y viram tarefa na lista Z"). Anexos até 50 MB (limite §12), não 10 MB | Fase 2 |
| C7 | 15+ vistas | **Adotar só** Lista, Kanban, Calendário e "Todas as tarefas" no MVP; Tabela e vistas guardadas na Fase 2; linha temporal na Fase 3. **Rejeitar** Workload, Mind map, Mapa, Atividade | MVP / Fase 2 / Fase 3 |
| C8 | Dashboards com widgets | **Adaptar**: dashboard diário fixo no MVP (Hoje, Atrasadas, Esta semana, E-mails em follow-up, Eventos do dia). Widgets configuráveis na Fase 2 | MVP / Fase 2 |
| C9 | Campos personalizados (e por tipo de tarefa) | **Adotar em versão curta**: texto, número, data, seleção, contacto, ligação. Modelo `TaskFieldDefinition` + valores em JSONB | Fase 2 |
| C10 | Tipos de tarefa e marcos | **Adotar só "Marco"** (tarefa sem duração, destacada no Calendário e na linha temporal) | Fase 2 |
| C11 | Tarefa em várias listas | **Fase 2**, como ligação "também em"; a tarefa tem uma lista principal | Fase 2 |
| C12 | Modelos de tarefa/lista/projeto | **Adotar**: modelos de projeto com datas relativas (ex.: "Auditoria HST", "Unidade curricular") | Fase 2 |
| C13 | Automações extensas, ClickApps a ligar/desligar | **Adaptar com contenção**: motor simples quando → se → então em BullMQ (ex.: ao mudar para Concluído, arquivar e-mail ligado). **Rejeitar** a configuração por ClickApps: boas predefinições, poucas opções | Fase 2 |
| C14 | Registo de tempo e estimativas | **Fase 2**, opcional por projeto (útil para HST/Lampreia) | Fase 2 |
| C15 | Lembretes independentes | **Adotar**: entidade `Reminder` ligada a tarefa, e-mail ou nada, partilhada com snooze/follow-up do Mail | MVP |
| C16 | Atalho global "nova tarefa" na app desktop | **Adotar** no Tauri (atalho global configurável) e captura rápida a partir da paleta de comandos | MVP (desktop) |
| C17 | Offline limitado a criar e ver | **Melhorar**: no desktop, criar e editar tarefas offline com fila e resolução de conflitos por campo | Fase 2 |
| C18 | Datas do pai calculadas das subtarefas | **Fase 2**, opção por projeto | Fase 2 |
| C19 | IA: agentes autónomos, Brain², Notetaker | **Não adotar agentes autónomos.** Manter o Assistente opt-in (§8): sugerir tarefas e prazos a partir de e-mails, sempre com confirmação | Fase 2 |
| C20 | Docs, Whiteboards, Chat, Formulários, Sprints, Goals, Workload | **Não adotar** (fora do âmbito de um utilizador; o OneDrive cobre documentos). Objetivos pessoais/académicos a reavaliar na Fase 3 | — |
| C21 | Lentidão em projetos grandes | **Adotar como requisito**: metas de desempenho em [performance-notes.md](performance-notes.md) testadas em CI | Fundação (MVP) |
| C22 | API pública REST v2 | **Fase 3**: "Importar do ClickUp" com token do utilizador, respeitando limites e Termos de Programador | Fase 3 |

## Alterações aplicadas ao documento geral (v1.3)

- **§7**: acrescentar estados por projeto em categorias (C2), modos de recorrência (C3), aviso de dependências (C4), lembretes (C15) e a lista de exclusões (C20).
- **§14, modelo de dados**: acrescentar `Space`, `TaskStatus`, `TaskDependency`, `TaskRecurrence`, `Reminder`, `TaskEmailLink`; e na Fase 2 `TaskFieldDefinition`, `TaskTemplate`, `AutomationRule`, `TimeEntry`.
- **§15, backlog MVP de tarefas**: acrescentar "responder ao e-mail ligado a partir da tarefa" (C5), "recorrência com três modos" (C3), "dashboard diário com Hoje/Atrasadas/Follow-up" (C8) e "atalho global de captura no desktop" (C16).

| Campo | Registo |
|---|---|
| **Responsável** | Claude (proposta), Gilberto (aprovado a 2026-10-29) |
| **Data** | 2026-10-29 |
