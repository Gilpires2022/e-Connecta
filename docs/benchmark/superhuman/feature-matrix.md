# Superhuman — Matriz de funcionalidades

Legenda de evidência: **D** = documentado no centro de ajuda oficial; **P** = anunciado na página de produto/blog; **N** = não verificado nesta ronda.

Prioridade e-Connecta: **MVP** (backlog do documento geral v1.2), **Fase 2**, **Não adotar**.

| Função | No Superhuman | Evidência | Equivalente e-Connecta | Prioridade |
|---|---|---|---|---|
| Atalhos de teclado em todas as ações | Sim; lista completa na paleta | D | Mapa de atalhos próprio, configurável | MVP |
| Paleta de comandos | Cmd/Ctrl+K, linguagem natural, mostra atalho | D | Paleta global para Mail, Tarefas, Projetos, Calendário | MVP |
| Aprendizagem de atalhos | Tooltips, sugestão após uso do rato | D | Dica de atalho após ação com rato (desligável) | MVP |
| Caixa unificada multi-conta | Alterna entre contas Gmail/Outlook | P | Caixa unificada das 5 contas + vista por conta | MVP |
| Contas IMAP/SMTP genéricas | Não suportado: só Gmail e Outlook. A Biosphere só entra como alias Gmail com reencaminhamento, ver [biosphere.md](../../product/contas/biosphere.md) | P/D | Suporte nativo IMAP/SMTP (Lampreia, Biosphere) | MVP |
| Split Inbox | 7 divisões pré-definidas + personalizadas | D | "Vistas" por regras: conta, remetente, domínio, etiqueta | MVP (básico), Fase 2 (regras avançadas) |
| Contadores por divisão | Total de conversas, não só não lidas | D | Contador de não lidas e total, à escolha | MVP |
| Snooze (Remind Me) | Sim | P | Adiar até data/hora; mais tarde "contexto" | MVP |
| Follow-up sem resposta | Lembrete se não houver resposta no prazo | P | Lembrete de follow-up ligado a tarefa opcional | MVP |
| Envio agendado | Send Later | P | Fila de envio agendado no backend (BullMQ) | MVP |
| Desfazer envio | Não confirmado nesta ronda | N | Janela configurável (5–30 s) antes do envio efetivo | MVP |
| Snippets | Frases, parágrafos ou e-mails; partilháveis em equipa | P | Modelos por conta, com variáveis | Fase 2 |
| Instant Intro | Agradece, move para BCC, responde | P | Ação "Apresentação" | Fase 2 |
| Pesquisa | Disponível na paleta | D | Pesquisa por remetente, assunto, corpo, anexo, conta | MVP (básica) |
| IA: escrever | Drafting/Editing mode, voz | D | Opcional, por função, com consentimento | Fase 2 |
| IA: resumo automático | 1 linha sob o assunto | D | Resumo de threads longas a pedido | Fase 2 |
| IA: respostas instantâneas | 3 sugestões | D | Avaliar depois do MVP | Fase 2 |
| IA: perguntas sobre a caixa (Ask AI) | Beta, desktop, indexa 1 ano | D | Avaliar; exige índice local/RGPD | Fase 2+ |
| Ativação da IA | Tudo-ou-nada | D | Granular por função e por conta | Diferenciador |
| Read statuses | Por conta; só mensagens enviadas pelo Superhuman | D | Não ativo por defeito; avaliar com parecer RGPD | Fase 2 / possivelmente não adotar |
| Bloqueio de pixels de tracking | Definição de imagens | D | Imagens descarregadas automaticamente na receção; rastreadores bloqueados (ADR-002) | MVP |
| Colaboração (partilhar conversa, comentar) | Sim | P | Fora do âmbito do MVP | Fase 2+ |
| Calendário no e-mail | Disponibilidade, e-mail→evento | P | Converter e-mail em evento | MVP (Produtividade avançada) |
| Converter e-mail em tarefa/projeto | Não anunciado | P | Núcleo do e-Connecta | MVP |
| Arquivo em OneDrive (.eml) | Não anunciado | P | Núcleo do e-Connecta | MVP |
| Assinaturas por conta | N | N | Assinatura por endereço e tipo de envio | MVP |
