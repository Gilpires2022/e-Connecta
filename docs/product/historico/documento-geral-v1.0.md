# Connecta — Documento Geral do Projeto

**Versão:** 1.0
**Objetivo:** Plataforma própria de produtividade, e-mail unificado, tarefas, projetos, calendário, contactos e arquivo no OneDrive.

> O projeto será desenvolvido com **engenharia reversa de produto/benchmarking**: observação de comportamentos, fluxos, funcionalidades e padrões de UX de aplicações existentes. Não será feita cópia de marcas, código proprietário, logótipos, textos, layouts exatos, APIs privadas, mecanismos de segurança ou termos de uso.

> Fonte: mensagem do Gilberto no projeto Conecta, 2026-10-14. Transcrição integral.

---

## 1. Visão do Connecta

O **Connecta** será uma central de trabalho pessoal e profissional que reúne:

- Cinco contas de e-mail;
- Caixa de entrada unificada;
- Assinaturas diferentes por conta;
- Tarefas e projetos;
- Kanban, listas e calendário;
- Contactos;
- Arquivo de e-mails e anexos no OneDrive;
- Lembretes, follow-ups, envio agendado e pesquisa global;
- Recursos de IA opcionais e controlados pelo utilizador.

### Slogan provisório

> **Tudo ligado. Tudo em fluxo.**

---

## 2. Plataformas

O primeiro lançamento abrangerá:

| Plataforma      | Tecnologia sugerida          | Objetivo                             |
| --------------- | ---------------------------- | ------------------------------------ |
| Web             | Next.js + React + TypeScript | Acesso por browser                   |
| Desktop         | Tauri + React + TypeScript   | Windows, macOS e Linux               |
| Backend/API     | NestJS ou Supabase           | Autenticação, sincronização e regras |
| Base de dados   | PostgreSQL                   | Dados estruturados e índices         |
| Fila de tarefas | Redis + BullMQ               | Sincronização de e-mails e OneDrive  |
| Ficheiros       | OneDrive via Microsoft Graph | Arquivo de e-mails e anexos          |

---

## 3. Contas de e-mail

| Conta                              | Tipo                   | Integração                  |
| ---------------------------------- | ---------------------- | --------------------------- |
| `gilpires@hotmail.com`             | Outlook.com            | Microsoft Graph + OAuth 2.0 |
| `27817@stu.ipbeja.pt`              | Microsoft 365 / IPBeja | Microsoft Graph + OAuth 2.0 |
| `gil.tangará@gmail.com`            | Gmail                  | Gmail API + OAuth 2.0       |
| `gilberto.pires@grupolampreia.com` | Webmail                | IMAP/SMTP via SSL/TLS       |
| `gilberto.pires@biosphere.pt`      | cPanel/Webmail         | IMAP/SMTP via SSL/TLS       |

### 3.1 Biosphere

Conforme o documento enviado:

```text
Conta: gilberto.pires@biosphere.pt
Servidor IMAP: mail.biosphere.pt
Porta IMAP: 993
Segurança: SSL/TLS
Servidor SMTP: mail.biosphere.pt
Porta SMTP: 465
Segurança: SSL/TLS
Autenticação: obrigatória
```

Serviços futuros possíveis:

```text
Calendário: CalDAV — mail.biosphere.pt:2080
Contactos: CardDAV — mail.biosphere.pt:2080
```

As alternativas sem SSL/TLS não serão usadas.

### 3.2 Grupo Lampreia

```text
Conta: gilberto.pires@grupolampreia.com
Servidor IMAP: grupolampreia.com
Porta: 993
Segurança: SSL/TLS
Autenticação: palavra-passe normal
```

SMTP a validar:

```text
Servidor SMTP provável: grupolampreia.com
Porta preferencial: 465 com SSL/TLS
Alternativa: 587 com STARTTLS
```

**Regra de segurança:** a aplicação não ignorará alertas de certificado. O certificado inválido indicado no Thunderbird deve ser resolvido ou o servidor correto validado antes da utilização.

---

## 4. Módulos do Connecta

```text
Connecta Início
Connecta Mail
Connecta Tarefas
Connecta Projetos
Connecta Calendário
Connecta Contactos
Connecta Drive
Connecta Assistente
Connecta Definições
```

### 4.1 Connecta Início

Painel único contendo:

- E-mails não lidos por conta;
- Mensagens prioritárias;
- Tarefas para hoje;
- Tarefas atrasadas;
- Próximos eventos;
- Projetos em curso;
- Atalhos para novo e-mail, tarefa, projeto e evento.

### 4.2 Connecta Mail

- Caixa de entrada unificada;
- Visualização individual por conta;
- Pastas IMAP e etiquetas;
- Pesquisa global;
- Compor, responder, responder a todos e encaminhar;
- Seleção explícita do remetente;
- Anexos;
- Favoritos;
- Arquivar, eliminar, marcar como lido/não lido;
- Agendar envio;
- Desfazer envio;
- Snooze/adiar e-mails;
- Lembretes para responder;
- Follow-up de mensagens sem resposta;
- Conversas agrupadas;
- Conversão de e-mail em tarefa, evento, contacto ou projeto;
- Arquivo automático/manual no OneDrive.

### 4.3 Connecta Tarefas

- Espaços de trabalho;
- Projetos, listas e tarefas;
- Subtarefas e checklists;
- Comentários e anexos;
- Prioridade, estado, prazo, etiquetas e responsável;
- Tarefas recorrentes;
- Lembretes;
- Dependências;
- Relação com e-mails e contactos;
- Visualizações em lista, Kanban e calendário.

### 4.4 Connecta Projetos

- Projetos pessoais, académicos e profissionais;
- Kanban;
- Planeamento por calendário;
- Linha temporal numa fase posterior;
- Documentos e e-mails ligados ao projeto;
- Indicadores de progresso;
- Permissões de equipa numa fase futura.

### 4.5 Connecta Calendário

- Calendário de tarefas, prazos e lembretes;
- Eventos manuais;
- Integração futura com Google Calendar, Microsoft 365 e CalDAV;
- Ligações entre eventos, tarefas, projetos e e-mails.

### 4.6 Connecta Contactos

- Contactos extraídos ou criados manualmente;
- Histórico de e-mails;
- Associação a empresas, projetos e tarefas;
- Integração futura com Google Contacts, Microsoft 365 e CardDAV.

### 4.7 Connecta Drive

Arquivo dos e-mails e anexos no OneDrive, com:

- Sincronização por conta;
- Pesquisa e histórico de arquivo;
- Estado de sincronização;
- Reprocessamento de falhas;
- Gestão de espaço;
- Exportação manual em `.eml`.

---

## 5. Assinaturas de e-mail

Cada endereço terá modelos independentes, aplicados automaticamente em:

- Novo e-mail;
- Resposta;
- Resposta a todos;
- Encaminhamento.

O utilizador poderá trocar ou editar a assinatura antes de enviar, sem alterar obrigatoriamente o modelo guardado.

| E-mail                             | Assinatura base                |
| ---------------------------------- | ------------------------------ |
| `gilpires@hotmail.com`             | Pessoal                        |
| `gil.tangará@gmail.com`            | Igual à pessoal                |
| `gilberto.pires@grupolampreia.com` | Grupo Lampreia                 |
| `27817@stu.ipbeja.pt`              | Mestrado                       |
| `gilberto.pires@biosphere.pt`      | Pessoal com endereço Biosphere |

### 5.1 Pessoal — Hotmail e Gmail

```text
Melhores cumprimentos | Best regards | Un saludo | Cordialement |
Cordiali saluti | 敬具

Gilberto Pires
Administrador
Telefone Portugal / WhatsApp: (+351) 910 226 390
Telefone Brasil / WhatsApp: (+55) 65 99987-6013
```

Inclui o selo **ANBIMA Profissional CPA-20**.

### 5.2 Grupo Lampreia

```text
Melhores cumprimentos | Best regards | Un saludo | Cordialement |
Cordiali saluti | 敬具

Gilberto Pires
Representante do Empregador para HST - Grupo Lampreia
Administrador — U.C. Portuguesa
Telemóvel / WhatsApp: (+351) 910 226 390
```

Inclui logótipos ANBIMA CPA-20, Grupo Lampreia e New Holland.

### 5.3 Mestrado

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

### 5.4 Biosphere

```text
Melhores cumprimentos | Best regards | Un saludo | Cordialement |
Cordiali saluti | 敬具

Gilberto Pires
Administrador
gilberto.pires@biosphere.pt
Telefone Portugal / WhatsApp: (+351) 910 226 390
Telefone Brasil / WhatsApp: (+55) 65 99987-6013
```

Inclui selo ANBIMA CPA-20.

---

## 6. Arquivo no OneDrive

O Connecta criará esta estrutura:

```text
OneDrive/
└── Correio/
    ├── gilpires_hotmail_com/
    │   ├── Entrada/
    │   ├── Enviados/
    │   ├── Arquivo/
    │   └── Anexos/
    ├── gilberto_pires_grupolampreia_com/
    │   ├── Entrada/
    │   ├── Enviados/
    │   ├── Arquivo/
    │   └── Anexos/
    ├── 27817_stu_ipbeja_pt/
    │   ├── Entrada/
    │   ├── Enviados/
    │   ├── Arquivo/
    │   └── Anexos/
    ├── gil_tangara_gmail_com/
    │   ├── Entrada/
    │   ├── Enviados/
    │   ├── Arquivo/
    │   └── Anexos/
    └── gilberto_pires_biosphere_pt/
        ├── Entrada/
        ├── Enviados/
        ├── Arquivo/
        └── Anexos/
```

### Regras de arquivo

- Mensagens gravadas em formato `.eml`;
- Anexos arquivados separadamente;
- Nome único baseado em data, remetente, assunto e identificador;
- Sincronização via Microsoft Graph / OneDrive API;
- Prevenção de duplicação usando conta, `Message-ID` e identificador da mensagem;
- Arquivo manual, automático e por regra;
- Registo de sucessos, falhas e novas tentativas;
- Nenhuma credencial será armazenada no OneDrive.

---

## 7. Engenharia reversa de produto e benchmarking

### 7.1 Objetivo

Compreender como aplicações de referência resolvem problemas de produtividade, e-mail, navegação e gestão de tarefas, para criar uma solução **original** e adequada ao Connecta.

### 7.2 Limites legais e éticos

Permitido:

- Usar os produtos publicamente disponíveis;
- Documentar fluxos de utilização;
- Avaliar funcionalidades, desempenho e acessibilidade;
- Consultar documentação oficial e APIs públicas;
- Estudar repositórios open source de acordo com as respetivas licenças;
- Criar testes e implementações independentes.

Não permitido:

- Copiar código fechado, design exato, ícones, marca, textos ou imagens;
- Contornar autenticação, licenças, DRM, proteção técnica ou restrições;
- Interferir com serviços de terceiros;
- Utilizar APIs internas/não documentadas;
- Fazer scraping em violação dos termos de serviço;
- Apresentar o Connecta como afiliado ou equivalente oficial a qualquer produto.

### 7.3 Produtos de referência

| Referência        | Área analisada                                                        | Resultado esperado                               |
| ----------------- | --------------------------------------------------------------------- | ------------------------------------------------ |
| Superhuman        | Fluxo rápido de e-mail, atalhos, snooze, follow-up, IA e pesquisa     | Especificação de produtividade no Connecta Mail  |
| Thunderbird       | IMAP/SMTP, MIME, pastas, certificados, assinaturas e múltiplas contas | Requisitos técnicos de compatibilidade           |
| Mailspring        | Caixa unificada, composição, pesquisa e desktop                       | Referência de navegação multi-conta              |
| Roundcube         | Webmail IMAP e gestão de pastas                                       | Casos de teste de IMAP                           |
| Nextcloud Mail    | E-mail integrado com calendário e contactos                           | Integração produtividade/comunicação             |
| ClickUp           | Organização de trabalho, vistas e dashboard                           | Estrutura de tarefas e projetos                  |
| Plane             | Kanban, ciclos e fluxo de projetos                                    | Referência para gestão visual                    |
| Vikunja           | Listas, etiquetas, API e tarefas                                      | Modelo simples para MVP                          |
| AppFlowy          | Espaços de trabalho, documentos e colaboração                         | Referência de arquitetura e UX                   |
| OpenProject       | Planeamento, permissões e relatórios                                  | Referência empresarial                           |
| Laravel Ecosystem | Organização visual por módulos/produtos                               | Inspiração para comunicar o ecossistema Connecta |

---

## 8. Benchmark do Superhuman

O Superhuman será avaliado funcionalmente a partir do site, demonstrações públicas, documentação, vídeos, utilização permitida e materiais oficiais.

### Funcionalidades a observar

| Função                     | Implementação própria no Connecta                          |
| -------------------------- | ---------------------------------------------------------- |
| Velocidade de navegação    | Atalhos, carregamento progressivo e cache local            |
| Command palette            | Comando global com pesquisa e ações                        |
| Caixa de entrada unificada | Consolidação das cinco contas                              |
| Split Inbox                | Filtros, categorias e prioridades configuráveis            |
| Snooze                     | Adiar e-mails até data/hora/contexto                       |
| Follow-up                  | Lembrar mensagens sem resposta                             |
| Send later                 | Agendar envio                                              |
| Undo send                  | Janela de cancelamento antes do envio efetivo              |
| Reminders                  | Lembretes para responder                                   |
| Snippets                   | Modelos rápidos de texto e respostas                       |
| Pesquisa                   | Pesquisa por remetente, assunto, conteúdo, anexo e conta   |
| IA de escrita              | Opcional, com consentimento                                |
| Resumos                    | Opcional, para threads extensas                            |
| Read status                | Apenas onde tecnicamente suportado e legalmente autorizado |
| Bloqueio de tracking       | Controlo de imagens remotas e rastreadores                 |

### Casos de uso a adotar

1. **Administrador:** gerir e-mails de trabalho, prazos, documentos, tarefas e follow-ups.
2. **Grupo Lampreia/HST:** associar e-mails a processos, projetos, tarefas recorrentes e evidências.
3. **Mestrado:** organizar disciplinas, comunicações docentes, trabalhos, leituras e calendários.
4. **Vida pessoal:** reunir Hotmail e Gmail, lembretes e contactos.
5. **Gestão de equipas futura:** distribuir tarefas, comentar, acompanhar progresso e manter registos.
6. **Comunicação comercial futura:** modelos, etiquetas, lembretes e CRM simples.

---

## 9. Arquitetura técnica

```text
connecta/
├── apps/
│   ├── web/                 # Next.js
│   ├── desktop/             # Tauri + React
│   └── api/                 # NestJS
├── packages/
│   ├── ui/                  # Componentes visuais
│   ├── shared/              # Tipos e utilitários
│   ├── mail-core/           # Serviços comuns de e-mail
│   ├── integrations/        # Google, Microsoft, IMAP, OneDrive
│   └── config/              # Configurações partilhadas
├── infrastructure/
│   ├── docker/
│   ├── database/
│   └── deployment/
├── docs/
│   ├── benchmark/
│   ├── architecture/
│   ├── security/
│   └── product/
└── .github/
    └── workflows/
```

### Serviços de integração

- **Microsoft Graph:** Outlook.com, Microsoft 365 e OneDrive;
- **Gmail API:** mensagens, rascunhos, envio, etiquetas e histórico;
- **IMAP:** leitura e sincronização das contas Grupo Lampreia e Biosphere;
- **SMTP:** envio por contas IMAP;
- **CalDAV/CardDAV:** integração futura de calendário e contactos da Biosphere;
- **WebSockets:** eventos, notificações e atualizações em tempo real.

---

## 10. Segurança, privacidade e RGPD

- OAuth 2.0 para Google e Microsoft;
- Tokens cifrados em repouso;
- Credenciais IMAP/SMTP cifradas;
- Segredos protegidos pelo cofre do sistema no desktop;
- TLS obrigatório;
- Validação rigorosa de certificados;
- Não guardar palavras-passe em texto simples;
- MFA para a conta Connecta;
- Registo de auditoria;
- Controlo de permissões;
- Política de retenção de dados;
- Exportação e eliminação de dados;
- IA apenas mediante ativação explícita;
- Sanitização de HTML de e-mails;
- Bloqueio configurável de imagens remotas e rastreadores;
- Proteção contra anexos potencialmente perigosos.

---

## 11. Modelo de dados inicial

```text
User
Workspace
EmailAccount
EmailFolder
EmailMessage
EmailThread
EmailAttachment
EmailSignature
EmailRule
EmailArchiveRecord
Contact
Project
ProjectList
Task
TaskComment
TaskAttachment
CalendarEvent
Notification
IntegrationConnection
AuditLog
```

### Relações fundamentais

```text
User → EmailAccount
EmailAccount → EmailFolder → EmailMessage
EmailMessage → EmailAttachment
EmailMessage ↔ Task
EmailMessage ↔ Project
EmailMessage ↔ Contact
EmailMessage → EmailArchiveRecord
Project → ProjectList → Task
Task → CalendarEvent
```

---

## 12. Backlog do MVP

### Épico 1 — Fundação

- [ ] Criar repositório privado `connecta`;
- [ ] Configurar monorepo;
- [ ] Configurar ambientes local, testes e produção;
- [ ] Configurar PostgreSQL, Redis e armazenamento;
- [ ] Login, sessões e perfil;
- [ ] Sistema de definições e notificações.

### Épico 2 — E-mail

- [ ] OAuth Microsoft para Hotmail;
- [ ] OAuth Microsoft para IPBeja;
- [ ] OAuth Google para Gmail;
- [ ] IMAP/SMTP Grupo Lampreia;
- [ ] IMAP/SMTP Biosphere;
- [ ] Sincronização de pastas;
- [ ] Caixa unificada;
- [ ] Leitura de mensagens;
- [ ] Composição, resposta e encaminhamento;
- [ ] Anexos;
- [ ] Escolha do remetente;
- [ ] Assinaturas por conta;
- [ ] Pesquisa básica;
- [ ] Notificações de novos e-mails.

### Épico 3 — OneDrive

- [ ] OAuth Microsoft Graph para OneDrive;
- [ ] Criar estrutura `Correio`;
- [ ] Exportar e-mails como `.eml`;
- [ ] Arquivar anexos;
- [ ] Prevenir duplicação;
- [ ] Fila de sincronização;
- [ ] Registo de falhas e novas tentativas.

### Épico 4 — Tarefas e projetos

- [ ] Criar projetos e listas;
- [ ] Criar tarefas e subtarefas;
- [ ] Prioridades, etiquetas, prazos e estados;
- [ ] Lista e Kanban;
- [ ] Criar tarefa a partir de e-mail;
- [ ] Associar e-mails e anexos a tarefas;
- [ ] Dashboard diário.

### Épico 5 — Produtividade

- [ ] Atalhos de teclado;
- [ ] Paleta de comandos;
- [ ] Snooze;
- [ ] Follow-up;
- [ ] Envio agendado;
- [ ] Desfazer envio;
- [ ] Pesquisa global;
- [ ] Calendário;
- [ ] Contactos.

---

## 13. Processo de benchmark

Para cada aplicação analisada, criar um registo em:

```text
docs/benchmark/<produto>/
├── overview.md
├── user-flows.md
├── feature-matrix.md
├── screenshots-publicas.md
├── performance-notes.md
├── legal-license-notes.md
└── connecta-decisions.md
```

### Estrutura mínima de cada análise

```text
Produto:
Versão/Data:
Fonte:
Objetivo analisado:
Fluxos observados:
Funcionalidades:
Pontos fortes:
Limitações:
Ideias adaptáveis:
Decisão Connecta:
Risco legal/licença:
Responsável:
```

---

## 14. Próximas ações

1. Criar repositório privado **Connecta**;
2. Registar domínio e verificar disponibilidade do nome;
3. Criar a identidade visual própria;
4. Criar contas OAuth no Google Cloud e Microsoft Entra;
5. Validar o SMTP e certificado do Grupo Lampreia;
6. Preparar os ficheiros HTML e imagens otimizadas das assinaturas;
7. Criar a estrutura `Correio` no OneDrive;
8. Fazer o benchmark documental de Superhuman, Thunderbird, Mailspring, ClickUp, Plane e Vikunja;
9. Criar wireframes originais do Connecta Mail e dashboard;
10. Iniciar o MVP pelo fluxo: **ligar conta → sincronizar → ler e responder → aplicar assinatura → arquivar no OneDrive → converter em tarefa**.
