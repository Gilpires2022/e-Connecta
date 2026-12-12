# Superhuman — Decisões e-Connecta

Estado: **aceite** (14/10/2026), alinhado com o documento geral v1.2.

| #   | Ideia observada                                               | Decisão e-Connecta                                                                                                                                                                                                           | Backlog / fase                      |
| --- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| S1  | Paleta de comandos com linguagem natural e atalho visível     | **Adotar**, global a todos os módulos (Mail, Tarefas, Projetos, Calendário), com nome próprio                                                                                                                                | Produtividade avançada (MVP)        |
| S2  | Aprendizagem de atalhos (tooltip + sugestão após uso do rato) | **Adotar**, com opção para desligar as sugestões                                                                                                                                                                             | Produtividade avançada (MVP)        |
| S3  | Divisões da caixa orientadas a ação                           | **Adaptar** como "Vistas": por conta, VIP, domínio, etiqueta e não lidas. Máximo recomendado de 7 visíveis                                                                                                                   | E-mail (básico) / Fase 2 (regras)   |
| S4  | Snooze                                                        | **Adotar**: data/hora no MVP; "contexto" (ex.: quando abrir o projeto X) em Fase 2                                                                                                                                           | Produtividade avançada (MVP)        |
| S5  | Follow-up quando não há resposta                              | **Adotar e ligar a tarefas**: o lembrete pode gerar uma tarefa com o e-mail associado                                                                                                                                        | Produtividade avançada (MVP)        |
| S6  | Envio agendado                                                | **Adotar**, executado no backend (fila BullMQ) para funcionar com a app fechada                                                                                                                                              | Produtividade avançada (MVP)        |
| S7  | Desfazer envio                                                | **Adotar**: janela configurável de 5 a 30 s antes da entrega à fila SMTP/Graph/Gmail                                                                                                                                         | Produtividade avançada (MVP)        |
| S8  | Snippets                                                      | **Adotar em Fase 2**, por conta, com variáveis (nome, data)                                                                                                                                                                  | Fase 2                              |
| S9  | IA tudo-ou-nada                                               | **Rejeitar o modelo**; e-Connecta ativa IA por função e por conta, desligada por defeito                                                                                                                                     | Fase 2                              |
| S10 | Read statuses (rastreio de aberturas)                         | **Não adotar no MVP**. Reavaliar só com parecer RGPD                                                                                                                                                                         | —                                   |
| S11 | Bloqueio de pixels de tracking                                | **Adotar**: os pixels de rastreio nunca são descarregados. As restantes imagens são descarregadas automaticamente na receção pelo servidor ([ADR-002](../../architecture/adr-002-imagens-na-rececao.md), pedido do Gilberto) | E-mail (MVP)                        |
| S12 | Instant Intro                                                 | **Fase 2**, como ação de paleta                                                                                                                                                                                              | Fase 2                              |
| S13 | Só Gmail/Outlook                                              | **Diferenciar**: IMAP/SMTP de primeira classe para Lampreia e Biosphere                                                                                                                                                      | E-mail (MVP)                        |
| S14 | Sem tarefas nem arquivo                                       | **Diferenciar**: e-mail → tarefa/projeto/evento e arquivo .eml no OneDrive                                                                                                                                                   | OneDrive + Tarefas e projetos (MVP) |

## Requisitos derivados

- **RQ-SH-01** Todas as ações do e-Connecta Mail têm atalho e entrada na paleta.
- **RQ-SH-02** A paleta indexa ações, contas, pastas, vistas, projetos e tarefas.
- **RQ-SH-03** Snooze, follow-up e envio agendado são processados no servidor e sobrevivem à app fechada.
- **RQ-SH-04** Desfazer envio retém a mensagem numa fila local/servidor até expirar a janela.
- **RQ-SH-05** Todas as imagens descarregadas na receção pelo servidor e mostradas automaticamente, exceto pixels de rastreio e spam ([ADR-002](../../architecture/adr-002-imagens-na-rececao.md)).
- **RQ-SH-06** Funções de IA desligadas por defeito, com consentimento por função.

| Campo           | Registo                                 |
| --------------- | --------------------------------------- |
| **Responsável** | Claude (proposta), Gilberto (aprovação) |
| **Data**        | 2026-10-14                              |
