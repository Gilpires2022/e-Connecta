# e-Connecta — Documentação Geral do Projeto

**Versão:** 1.3
**Data:** 29 de outubro de 2026
**Estado:** Especificação inicial / MVP em planeamento
**Alteração posterior (14/10/2026, a pedido do Gilberto):** as imagens remotas deixam de ser bloqueadas e passam a ser descarregadas automaticamente na receção (secções 5, 11, 12 e 16). Ver [ADR-002](../architecture/adr-002-imagens-na-rececao.md).
**Correção (16/11/2026):** e-mail Gmail corrigido para `gil.tangara@gmail.com` (sem acento), confirmado pelo Gilberto.
**v1.3 (29/10/2026, aprovado pelo Gilberto):** decisões do [benchmark ClickUp](../benchmark/clickup/connecta-decisions.md) aplicadas às secções 7, 14 e 15. Versão anterior em [historico/documento-geral-v1.2.md](historico/documento-geral-v1.2.md).

> Fonte: mensagem do Gilberto no projeto Conecta, 14/10/2026. Transcrição integral. Versão anterior em [historico/documento-geral-v1.0.md](historico/documento-geral-v1.0.md).

> **e-Connecta** é uma plataforma própria para centralizar e-mails, tarefas, projetos, calendário, contactos, documentos e produtividade pessoal/profissional.

**Slogan provisório:** _Tudo ligado. Tudo em fluxo._

---

## 1. Princípios do projeto

O e-Connecta será criado através de **benchmarking e engenharia reversa de produto**: estudo de funcionalidades, experiência de utilização, fluxos públicos, documentação oficial e projetos open source.

### Permitido

- Avaliar produtos disponíveis publicamente;
- Documentar fluxos, funcionalidades e critérios de usabilidade;
- Consultar documentação, APIs públicas e repositórios open source;
- Implementar soluções próprias inspiradas em boas práticas observadas.

### Não permitido

- Copiar código proprietário, marcas, textos, logótipos ou interface visual;
- Contornar autenticação, licenças, proteções técnicas ou APIs privadas;
- Fazer scraping ou automações que violem termos de serviço;
- Reutilizar código open source sem validar licença, atribuição e obrigações.

---

## 2. Plataformas e arquitetura

O lançamento inicial será em **web e desktop**.

| Camada                          | Tecnologia decidida                          |
| ------------------------------- | -------------------------------------------- |
| Web                             | Next.js + React + TypeScript                 |
| Desktop                         | Tauri + React + TypeScript                   |
| Backend                         | NestJS + TypeScript                          |
| Base de dados                   | PostgreSQL                                   |
| Processamento assíncrono        | Redis + BullMQ                               |
| Tempo real                      | WebSockets                                   |
| Pesquisa MVP                    | PostgreSQL Full-Text Search                  |
| Armazenamento de e-mails/anexos | OneDrive via Microsoft Graph                 |
| E-mail Google                   | Gmail API + OAuth 2.0                        |
| E-mail Microsoft                | Microsoft Graph + OAuth 2.0                  |
| E-mail IMAP                     | ImapFlow                                     |
| Envio SMTP                      | Nodemailer                                   |
| Segurança de credenciais        | Cifragem + cofre seguro do sistema operativo |
| Monitorização                   | Sentry + logs estruturados                   |

### Estrutura inicial do repositório

```text
connecta/
├── apps/
│   ├── web/                 # Next.js
│   ├── desktop/             # Tauri + React
│   └── api/                 # NestJS
├── packages/
│   ├── ui/                  # Design system e-Connecta
│   ├── shared/              # Tipos e utilitários
│   ├── mail-core/           # Núcleo de e-mail
│   ├── integrations/        # Google, Microsoft, IMAP, OneDrive
│   └── config/              # Configurações partilhadas
├── infrastructure/
│   ├── database/
│   ├── docker/
│   └── deployment/
├── docs/
│   ├── architecture/
│   ├── benchmark/
│   ├── product/
│   └── security/
└── .github/
    └── workflows/
```

---

## 3. Identidade visual e interface

### Direção visual

- Moderna, profissional, intuitiva e colorida;
- Módulos reconhecíveis por cor e ícone;
- Layout limpo com cartões, sombras subtis e ótima legibilidade;
- Navegação lateral fixa e área central focada no conteúdo;
- Atalhos de teclado e paleta de comandos;
- Design responsivo para web e desktop.

### Módulos

```text
e-Connecta Início
e-Connecta Mail
e-Connecta Tarefas
e-Connecta Projetos
e-Connecta Calendário
e-Connecta Contactos
e-Connecta Drive
e-Connecta Assistente
e-Connecta Definições
```

### Proposta de cores por módulo

| Módulo     | Cor                    |
| ---------- | ---------------------- |
| Início     | Azul                   |
| Mail       | Violeta                |
| Tarefas    | Turquesa               |
| Projetos   | Verde                  |
| Calendário | Coral                  |
| Contactos  | Amarelo                |
| Drive      | Azul-petróleo          |
| Assistente | Gradiente azul/violeta |

---

## 4. Contas de e-mail

| Conta                              | Tipo                   | Integração                  |
| ---------------------------------- | ---------------------- | --------------------------- |
| `gilpires@hotmail.com`             | Outlook.com            | Microsoft Graph + OAuth 2.0 |
| `27817@stu.ipbeja.pt`              | Microsoft 365 / IPBeja | Microsoft Graph + OAuth 2.0 |
| `gil.tangara@gmail.com`            | Gmail                  | Gmail API + OAuth 2.0       |
| `gilberto.pires@grupolampreia.com` | Webmail                | IMAP/SMTP SSL/TLS           |
| `gilberto.pires@biosphere.pt`      | cPanel/Webmail         | IMAP/SMTP SSL/TLS           |

### 4.1 Biosphere

Configuração baseada no documento fornecido:

```text
Conta: gilberto.pires@biosphere.pt
Servidor IMAP: mail.biosphere.pt
Porta IMAP: 993
Segurança: SSL/TLS
Servidor SMTP: mail.biosphere.pt
Porta SMTP: 465
Segurança: SSL/TLS
Autenticação: obrigatória
Utilizador: gilberto.pires@biosphere.pt
```

Integrações futuras:

```text
CalDAV/CardDAV: mail.biosphere.pt:2080
```

Não utilizar portas não seguras.

### 4.2 Grupo Lampreia

```text
Conta: gilberto.pires@grupolampreia.com
Servidor IMAP: grupolampreia.com
Porta IMAP: 993
Segurança: SSL/TLS
Autenticação: palavra-passe normal
```

SMTP a validar:

```text
Servidor provável: grupolampreia.com
Preferência: porta 465 / SSL/TLS
Alternativa: porta 587 / STARTTLS
```

**Obrigatório:** validar e corrigir o certificado SSL apresentado pelo servidor. O e-Connecta não ignorará certificados inválidos.

---

## 5. e-Connecta Mail

### Funcionalidades do MVP

- Caixa de entrada unificada;
- Filtro por conta, pasta, remetente, data, não lidos, favoritos e anexos;
- Acesso individual às pastas de cada conta;
- Leitura de e-mails em conversas;
- Compor, responder, responder a todos e encaminhar;
- Seleção explícita da conta remetente;
- Rascunhos, enviados, arquivo, spam e lixo;
- Anexos e pré-visualização;
- Pesquisa básica global;
- Notificações;
- Conversão de e-mail em tarefa, evento, contacto ou projeto;
- Arquivo manual e automático no OneDrive.

### Produtividade inspirada em benchmarking

- Paleta de comandos;
- Atalhos de teclado;
- Snooze/adiamento;
- Lembretes de resposta;
- Follow-up de mensagens sem resposta;
- Agendamento de envio;
- Desfazer envio antes da transmissão efetiva;
- Modelos de resposta;
- Deteção de anexo possivelmente esquecido;
- Bloqueio de rastreadores (pixels invisíveis); imagens externas descarregadas automaticamente;
- Pesquisa por conteúdo, remetente, assunto, conta e anexo.

---

## 6. Assinaturas de e-mail

Cada conta terá assinatura independente, aplicada automaticamente em:

- E-mail novo;
- Resposta;
- Resposta a todos;
- Encaminhamento.

O utilizador poderá editar ou trocar a assinatura antes do envio.

| Conta                              | Assinatura                   |
| ---------------------------------- | ---------------------------- |
| `gilpires@hotmail.com`             | Pessoal                      |
| `gil.tangara@gmail.com`            | Igual à pessoal              |
| `gilberto.pires@grupolampreia.com` | Institucional Grupo Lampreia |
| `27817@stu.ipbeja.pt`              | Mestrado                     |
| `gilberto.pires@biosphere.pt`      | Pessoal + endereço Biosphere |

### Pessoal — Hotmail e Gmail

```text
Melhores cumprimentos | Best regards | Un saludo | Cordialement |
Cordiali saluti | 敬具

Gilberto Pires
Administrador
Telefone Portugal / WhatsApp: (+351) 910 226 390
Telefone Brasil / WhatsApp: (+55) 65 99987-6013
```

Inclui selo ANBIMA Profissional CPA-20.

### Grupo Lampreia

```text
Melhores cumprimentos | Best regards | Un saludo | Cordialement |
Cordiali saluti | 敬具

Gilberto Pires
Representante do Empregador para HST - Grupo Lampreia
Administrador — U.C. Portuguesa
Telemóvel / WhatsApp: (+351) 910 226 390
```

Inclui logótipos ANBIMA CPA-20, Grupo Lampreia e New Holland.

### Mestrado

```text
Melhores cumprimentos | Best regards | Un saludo | Cordialement |
Cordiali saluti | 敬具

Gilberto Pires
Mestrando em HST
27817@stu.ipbeja.pt
Administrador
Telemóvel: (+351) 910 226 390
```

Inclui selo ANBIMA CPA-20.

### Biosphere

```text
Melhores cumprimentos | Best regards | Un saludo | Cordialement |
Cordiali saluti | 敬具

Gilberto Pires
Administrador
gilberto.pires@biosphere.pt
Telefone Portugal / WhatsApp: (+351) 910 226 390
Telefone Brasil / WhatsApp: (+55) 65 99987-6013
```

Inclui selo ANBIMA Profissional CPA-20.

---

## 7. e-Connecta Tarefas e Projetos

### Estrutura

```text
Espaço (área: Pessoal, Mestrado, Grupo Lampreia/HST, Biosphere)
└── Projeto (opcional)
    └── Lista
        └── Tarefa
            └── Subtarefa (1 nível no MVP; até 3 na Fase 2)
```

Sem subpastas. Na Fase 2, uma tarefa pode aparecer "também em" outras listas, mantendo uma lista principal.

### Tarefas

- Espaços de trabalho;
- Projetos, listas, tarefas e subtarefas;
- Checklists;
- Etiquetas, prioridades (4 níveis + sem prioridade), datas de início opcionais e prazos com hora opcional;
- Estados configuráveis por projeto, cada um numa de 4 categorias fixas: Por fazer, Em curso, Concluído, Cancelado. O Kanban agrupa por estado e "concluído" decide-se pela categoria;
- Responsáveis (1 no MVP) e permissões futuras;
- Tarefas recorrentes com três modos: por agenda, ao concluir, e X dias depois de concluir. Gravadas como RRULE (RFC 5545). Cada recorrência cria uma nova instância, que copia descrição, etiquetas, checklist (desmarcada) e subtarefas;
- Dependências "bloqueia / bloqueada por", com aviso ao concluir uma tarefa ainda bloqueada. Na Fase 2, adiar uma tarefa propõe novas datas às dependentes, sem as mudar sozinho;
- Comentários e anexos;
- Lembretes ligados a uma tarefa, a um e-mail ou a nada, partilhados com o snooze e o follow-up do Mail;
- Ligação com e-mails, contactos, documentos e eventos.

### Tarefas e e-mail

- Criar tarefa a partir de um e-mail, com os anexos e a ligação à conversa;
- A ligação à conversa usa `Message-ID`, `In-Reply-To` e `References`, não o assunto, por isso resiste a mudanças de assunto;
- As novas respostas da conversa aparecem no histórico da tarefa;
- Responder à conversa a partir da tarefa, com a conta remetente e a assinatura corretas (secção 6);
- Fase 2: regras sobre as cinco contas ("e-mails de X ou com etiqueta Y criam tarefa na lista Z"), com anexos até 50 MB.

### Visualizações

- Lista;
- Kanban;
- Calendário;
- Todas as tarefas, com filtros;
- Dashboard diário fixo: Hoje, Atrasadas, Esta semana, E-mails em follow-up e Eventos do dia;
- Fase 2: Tabela, vistas guardadas (filtros e agrupamento) e dashboard com widgets configuráveis;
- Fase 3: linha temporal.

### Projetos

- Projetos pessoais, académicos e profissionais;
- Progresso e tarefas associadas;
- E-mails e ficheiros relacionados;
- Estrutura adequada a HST, Grupo Lampreia, mestrado e vida pessoal.

### Desktop

- Atalho global configurável para captura rápida de tarefa (Tauri), também disponível na paleta de comandos.

### Fase 2

- Campos personalizados (texto, número, data, seleção, contacto, ligação);
- Tipo "Marco" (sem duração, destacado no Calendário e na linha temporal);
- Modelos de projeto com datas relativas (ex.: "Auditoria HST", "Unidade curricular");
- Automações simples quando → se → então, executadas em BullMQ. Sem painel de dezenas de opções: boas predefinições;
- Registo de tempo e estimativas, opcionais por projeto;
- Datas da tarefa principal calculadas a partir das subtarefas, opcional por projeto;
- Tarefas offline no desktop (criar e editar), com fila e resolução de conflitos por campo;
- Assistente opt-in sugere tarefas e prazos a partir de e-mails, sempre com confirmação.

### Fase 3

- Importar do ClickUp pela API pública, com o token do utilizador;
- Reavaliar objetivos pessoais e académicos.

### Fora do âmbito

Docs, quadros brancos, chat, formulários, sprints, carga de trabalho de equipa, mind maps e agentes de IA autónomos. Os documentos ficam no OneDrive.

### Desempenho

Metas testadas em CI: abrir uma lista com 2 000 tarefas em menos de 1 s, mover um cartão no Kanban em menos de 100 ms na interface, e pesquisa global em menos de 500 ms. Detalhe em [performance-notes do ClickUp](../benchmark/clickup/performance-notes.md).

---

## 8. Calendário, contactos e assistente

### Calendário

- Eventos manuais;
- Prazos e lembretes de tarefas;
- Integração futura com Google Calendar, Microsoft 365 e CalDAV;
- Associação de eventos a e-mails, tarefas e projetos.

### Contactos

- Criação manual e extração assistida de e-mails;
- Histórico de conversas;
- Associação a empresas, tarefas e projetos;
- Integração futura com Google Contacts, Microsoft 365 e CardDAV.

### Assistente

Funcionalidade opcional e com consentimento explícito:

- Resumo de conversas;
- Sugestões de resposta;
- Extração de tarefas, datas e contactos;
- Priorização de mensagens;
- Pesquisa semântica futura.

---

## 9. OneDrive — arquivo de e-mails e anexos

Todos os e-mails relevantes serão arquivados no OneDrive via Microsoft Graph.

```text
OneDrive/
└── Correio/
    └── <conta>/
        ├── Entrada/
        │   └── <ano>/
        ├── Enviados/
        │   └── <ano>/
        ├── Arquivo/
        │   └── <ano>/
        ├── Anexos/
        └── Falhas/
```

Exemplo:

```text
Correio/
└── gilberto_pires_biosphere_pt/
    ├── Entrada/2026/
    ├── Enviados/2026/
    ├── Arquivo/2026/
    ├── Anexos/
    └── Falhas/
```

### Regras de arquivo

- E-mail guardado em formato `.eml`;
- Anexos gravados separadamente;
- Nomes de ficheiro sanitizados;
- Identificador único e hash SHA-256;
- Deduplicação por conta, `Message-ID`, identificador da origem e hash;
- Estado de sincronização registado no PostgreSQL;
- Fila para reprocessamento de falhas;
- Arquivo manual, automático e por regras.

---

## 10. Anexos, imagens e Microsoft Office

### Formatos suportados

| Formato | Ação inicial                                                                |
| ------- | --------------------------------------------------------------------------- |
| `.docx` | Pré-visualizar, descarregar e abrir externamente/no Word                    |
| `.xlsx` | Pré-visualizar tabelas, descarregar e abrir externamente/no Excel           |
| `.pptx` | Pré-visualizar diapositivos, descarregar e abrir externamente/no PowerPoint |
| `.txt`  | Ler no e-Connecta                                                           |
| `.html` | Pré-visualizar em ambiente isolado                                          |
| `.pdf`  | Visualizar no e-Connecta                                                    |
| `.csv`  | Ler em tabela                                                               |
| Imagens | Visualizar, descarregar e associar a tarefas/projetos                       |

### Abertura de ficheiros

**Desktop**

- Abrir na aplicação padrão do sistema;
- Abrir em Word, Excel ou PowerPoint quando instalados;
- Guardar como e abrir localização do ficheiro.

**Web**

- Pré-visualização segura;
- Download;
- “Abrir no Office” quando o ficheiro estiver no OneDrive/SharePoint e existirem permissões.

### Regras para macros e formatos legados

- `.doc`, `.xls`, `.ppt`: download e abertura externa no MVP;
- `.docm`, `.xlsm`, `.pptm`: sinalizar como ficheiros com macros;
- O e-Connecta nunca executará macros;
- Documentos protegidos por palavra-passe serão abertos externamente.

---

## 11. Imagens recebidas por e-mail

### Imagens anexadas

Ao receber e-mail com imagens anexadas, o e-Connecta deverá:

1. Registar metadados, MIME, tamanho e hash;
2. Descarregar a imagem para armazenamento temporário seguro;
3. Criar miniatura;
4. Exibir na mensagem;
5. Arquivar cópia no OneDrive;
6. Permitir visualizar, descarregar ou associar a uma tarefa/projeto.

### Imagens incorporadas (CID)

- Descarregar e guardar localmente;
- Resolver referências `CID`;
- Exibir sem depender de servidor externo;
- Arquivar juntamente com o e-mail.

### Imagens remotas

- Descarregadas automaticamente na receção, pelo servidor do e-Connecta (proxy), e mostradas sem pedir autorização;
- Exceções: pixels de rastreio invisíveis e e-mails em spam/lixo (carregáveis com um clique);
- Opção por remetente para bloquear, se o utilizador quiser;
- Nunca permitir scripts no HTML.

### Tipos aceites inicialmente

```text
JPEG, PNG, GIF, WebP, HEIC/HEIF e SVG sanitizado
```

---

## 12. Segurança de mensagens e anexos

- TLS obrigatório;
- Verificação rigorosa de certificados;
- OAuth 2.0 para Google e Microsoft;
- Tokens e credenciais cifrados;
- Cofre do sistema na aplicação desktop;
- Não guardar senhas em texto simples;
- Sanitização de HTML e SVG;
- `iframe sandbox` para HTML;
- Bloqueio de scripts, iframes e rastreadores; imagens externas descarregadas via proxy do servidor;
- Validação de MIME, extensão e hash;
- Bloqueio de execução de ficheiros perigosos;
- Limites de tamanho configuráveis;
- Registos de auditoria;
- Proteção de dados e conformidade com RGPD.

### Limites iniciais

| Elemento                    | Limite |
| --------------------------- | -----: |
| Anexo individual            |  50 MB |
| E-mail completo             |  75 MB |
| Pré-visualização automática |  25 MB |

---

## 13. Benchmark e referências

| Produto/projeto   | Objetivo de análise                                                  |
| ----------------- | -------------------------------------------------------------------- |
| Superhuman        | Produtividade de e-mail, velocidade, atalhos, snooze, follow-up e IA |
| Thunderbird       | IMAP/SMTP, certificados, assinaturas, MIME e multi-conta             |
| Mailspring        | Desktop, caixa unificada e composição                                |
| Roundcube         | Gestão IMAP e pastas                                                 |
| Nextcloud Mail    | E-mail, calendário e contactos                                       |
| ClickUp           | Tarefas, dashboards e vistas                                         |
| Plane             | Kanban, ciclos e fluxo de projeto                                    |
| Vikunja           | Estrutura simples de tarefas e API                                   |
| AppFlowy          | Espaços, documentos e colaboração                                    |
| OpenProject       | Planeamento, permissões e gestão empresarial                         |
| Laravel Ecosystem | Comunicação visual de módulos de um ecossistema                      |

Para cada benchmark:

```text
Produto:
Data e versão:
Fontes públicas consultadas:
Fluxos observados:
Funcionalidades:
Pontos fortes e limitações:
Ideias adaptáveis:
Decisões para o e-Connecta:
Licença/riscos:
```

---

## 14. Modelo de dados inicial

```text
User
Workspace
EmailAccount
EmailFolder
EmailThread
EmailMessage
EmailAttachment
EmailSignature
EmailRule
EmailArchiveRecord
Contact
Space
Project
ProjectList
Task
TaskStatus
TaskDependency
TaskRecurrence
TaskEmailLink
TaskComment
TaskAttachment
Reminder
CalendarEvent
Notification
IntegrationConnection
AuditLog
```

### Relações principais

```text
User → EmailAccount
EmailAccount → EmailFolder → EmailMessage
EmailMessage → EmailAttachment
EmailMessage ↔ Task
EmailMessage ↔ Project
EmailMessage ↔ Contact
EmailMessage → EmailArchiveRecord
Space → Project → ProjectList → Task
Project → TaskStatus
Task → Task (subtarefa)
Task ↔ Task (TaskDependency)
Task → TaskRecurrence
Task ↔ EmailThread (TaskEmailLink)
Reminder → Task | EmailMessage
Task → CalendarEvent
```

Fase 2: `TaskFieldDefinition` (valores em JSONB), `TaskTemplate`, `AutomationRule`, `TimeEntry`.

---

## 15. Backlog do MVP

### Fundação

- [ ] Criar monorepo privado `connecta`;
- [ ] Configurar web, desktop, API e base de dados;
- [ ] Configurar ambientes local, teste e produção;
- [ ] Login, sessões, perfil e definições;
- [ ] Notificações e auditoria;
- [ ] Cofre de credenciais.

### E-mail

- [ ] OAuth Microsoft para Hotmail e IPBeja;
- [ ] OAuth Google para Gmail;
- [ ] IMAP/SMTP Grupo Lampreia;
- [ ] IMAP/SMTP Biosphere;
- [ ] Sincronização de mensagens e pastas;
- [ ] Caixa unificada;
- [ ] Leitura, composição, resposta e encaminhamento;
- [ ] Assinaturas independentes;
- [ ] Anexos e pesquisa;
- [ ] Notificações de novos e-mails.

### OneDrive

- [ ] Ligação por Microsoft Graph;
- [ ] Criar estrutura `Correio/`;
- [ ] Arquivar e-mails em `.eml`;
- [ ] Arquivar anexos;
- [ ] Deduplicação;
- [ ] Fila, histórico e reprocessamento.

### Tarefas e projetos

- [ ] Espaços, projetos, listas, tarefas e subtarefas;
- [ ] Prazos, estados por projeto (4 categorias), etiquetas e prioridades;
- [ ] Recorrência com três modos (agenda, ao concluir, X dias depois);
- [ ] Dependências com aviso ao concluir;
- [ ] Lembretes ligados a tarefas e e-mails;
- [ ] Lista, Kanban, Calendário e Todas as tarefas;
- [ ] Criar tarefa a partir de e-mail;
- [ ] Responder ao e-mail ligado a partir da tarefa;
- [ ] Associar mensagens e documentos;
- [ ] Dashboard diário (Hoje, Atrasadas, Esta semana, Follow-up, Eventos);
- [ ] Atalho global de captura no desktop.

### Ficheiros e Office

- [ ] Download seguro de anexos;
- [ ] Pré-visualização de PDF, TXT, imagens e HTML;
- [ ] Pré-visualização de DOCX, XLSX e PPTX;
- [ ] Abrir no sistema operativo;
- [ ] Abrir no Office/Office Web quando possível;
- [ ] Deteção de macros;
- [ ] Arquivo no OneDrive.

### Produtividade avançada

- [ ] Paleta de comandos;
- [ ] Atalhos de teclado;
- [ ] Snooze, lembretes e follow-up;
- [ ] Envio agendado e desfazer envio;
- [ ] Calendário e contactos;
- [ ] Assistente com IA opt-in.

---

## 16. Critérios de aceitação do primeiro MVP

O MVP será considerado funcional quando permitir:

1. Ligar as cinco contas de e-mail;
2. Ler e organizar mensagens numa caixa unificada;
3. Enviar, responder e encaminhar usando a assinatura correta;
4. Receber, mostrar e descarregar anexos e imagens;
5. Mostrar imagens remotas automaticamente, descarregadas na receção, sem rastreadores;
6. Guardar e-mails em `.eml` e anexos no OneDrive;
7. Abrir ficheiros Office, PDF, texto, HTML e imagens de forma segura;
8. Criar tarefas a partir de e-mails;
9. Gerir projetos e tarefas em lista e Kanban;
10. Usar web e desktop com sincronização segura.
