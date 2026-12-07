# ClickUp — Matriz de funcionalidades

Legenda de evidência: **D** = documentação oficial (help.clickup.com, notas de versão, API); **S** = fonte secundária (Wikipédia, avaliações, agregadores); **N** = não verificado nesta ronda.

Coluna **No e-Connecta (v1.2)**: **Sim** = já previsto no documento geral; **Parcial** = previsto mas menos detalhado; **Não** = ausente.

| Função | No ClickUp | Evid. | No e-Connecta (v1.2) | Requisito e-Connecta proposto | Prioridade |
|---|---|---|---|---|---|
| Hierarquia Workspace → Espaço → Pasta → Lista → Tarefa | Sim | D | Parcial (espaços, projetos, listas, tarefas, §7) | Espaço (área de vida) → Projeto (opcional) → Lista → Tarefa | MVP |
| Subtarefas | Sim | D | Sim | 1 nível no MVP | MVP |
| Subtarefas aninhadas (vários níveis) | Sim (ClickApp) | D | Não | Até 3 níveis | Fase 2 |
| Checklists dentro da tarefa | Sim | S | Sim | Sim | MVP |
| Tarefa em várias listas | Sim (lista "casa") | D | Não | "Também em" (ligação, não cópia) | Fase 2 |
| Estados personalizáveis por local | Sim, com categorias | D/S | Parcial ("estados") | Estados por projeto em 4 categorias fixas | MVP |
| Prioridades | 4 níveis | S | Sim | 4 níveis + sem prioridade | MVP |
| Etiquetas | Sim, por Espaço | S | Sim | Etiquetas globais do utilizador | MVP |
| Datas de início e prazo | Sim | D | Parcial (prazos) | Início opcional + prazo com hora opcional | MVP |
| Responsáveis múltiplos | Sim | S | Sim (futuro) | 1 responsável no MVP (uso pessoal) | MVP |
| Campos personalizados | Sim; por tipo de tarefa (2026) | D | Não | Conjunto limitado de tipos | Fase 2 |
| Tipos de tarefa (marco, bug…) | Sim | D | Não | "Marco" como tipo especial | Fase 2 |
| Recorrência por agenda / ao concluir / X dias depois | Sim | D | Parcial ("tarefas recorrentes") | Os três modos, em RRULE (RFC 5545) | MVP |
| Recorrência: nova tarefa vs reaproveitar | Sim | D | Não | Nova instância por defeito | MVP |
| Dependências bloqueia / à espera de | Sim | D | Sim | Sim, com aviso ao concluir | MVP |
| Reagendar dependências em cadeia | Sim (ClickApp) | D | Não | Proposta de reagendamento, não automático | Fase 2 |
| Datas do pai calculadas das subtarefas | Sim (Business Plus, 2026) | D | Não | Opção por projeto | Fase 2 |
| Comentários e anexos | Sim | D | Sim | Sim | MVP |
| Ligação a e-mails | Sim (Email ClickApp) | D | Sim (e-mail→tarefa, §5 e §15) | Tarefa guarda ligação à conversa e anexos | MVP |
| Enviar e-mail a partir da tarefa | Sim; 1–2 contas por plano | D | Não explícito | Compor a partir da tarefa com conta e assinatura certas | MVP |
| Respostas do e-mail no histórico da tarefa | Sim (quebra se o assunto mudar) | D | Não | Por `Message-ID`/`References`, não pelo assunto | MVP |
| Criar tarefa enviando e-mail para endereço da lista | Sim (< 10 MB) | D | Não | Regra sobre e-mails recebidos nas 5 contas | Fase 2 |
| Vista Lista | Sim | D | Sim | Sim | MVP |
| Vista Quadro (Kanban) | Sim | D | Sim | Sim | MVP |
| Vista Calendário | Sim | D | Sim | Sim (com eventos do módulo Calendário) | MVP |
| Vista Tabela | Sim | D | Não | Sim | Fase 2 |
| Gantt / Linha temporal | Sim; baselines (2026) | D | Sim, fase posterior | Linha temporal simples | Fase 3 |
| Workload / Equipa | Sim | D | Não | Não adotar (utilizador único) | — |
| Mind map, Mapa, Atividade | Sim | D | Não | Não adotar | — |
| Vistas guardadas, privadas, fixadas | Sim | D | Não | Vistas guardadas (filtros + agrupamento) | Fase 2 |
| Vista "Everything" (todas as tarefas) | Sim | D | Parcial (dashboard diário) | "Todas as tarefas" com filtros | MVP |
| Dashboards com widgets | Sim | D | Parcial (dashboard diário) | Dashboard diário fixo; widgets depois | MVP / Fase 2 |
| Modelos de tarefa/lista/projeto | Sim | S | Não | Modelos de projeto (HST, mestrado) | Fase 2 |
| Automações (gatilho → ação) | Sim, muito extensas | D | Não | Motor simples quando/se/então | Fase 2 |
| Registo de tempo e estimativas | Sim | S | Não | Estimativa + cronómetro opcionais | Fase 2 |
| Lembretes independentes | Sim | D | Parcial (lembretes de tarefa e de e-mail) | Lembrete ligado a tarefa, e-mail ou nada | MVP |
| Notificações / caixa de notificações | Sim | S | Sim (fundação) | Centro de notificações único | MVP |
| Sprints, Objetivos (Goals) | Sim | S | Não | Não adotar (objetivos talvez Fase 3) | — |
| Docs, Whiteboards, Chat, Formulários | Sim | D | Não | Não adotar | — |
| IA (Brain², Super Agents, Notetaker) | Sim | D | Parcial (Assistente opt-in, §8) | Extrair tarefas de e-mails, opt-in | Fase 2 |
| Pesquisa global | Sim | S | Sim | PostgreSQL FTS incluindo tarefas | MVP |
| App desktop com atalho global "nova tarefa" | Sim (`Ctrl+E`) | D | Parcial (atalhos e paleta) | Atalho global do Tauri | MVP (desktop) |
| Modo offline | Fraco (criar e ver) | D | Não para tarefas | Criar e editar offline com fila | Fase 2 |
| API pública REST + webhooks | Sim (100–10 000 pedidos/min) | D | — | Importação opcional de dados ClickUp | Fase 3 |
| Importação de outras ferramentas | Sim | S | Não | CSV e ClickUp via API pública | Fase 3 |
