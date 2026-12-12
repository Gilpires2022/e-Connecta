# Conta Biosphere — configuração e compatibilidade

Fonte: e-mail automático do cPanel "Client configuration settings for gilberto.pires@biosphere.pt", enviado a gilpires@hotmail.com em 14/10/2026 e partilhado pelo Gilberto em PDF. Nenhuma palavra-passe consta do documento nem deste ficheiro.

## Configuração (só ligações seguras)

| Serviço | Servidor                                                                            | Porta | Segurança | Uso no e-Connecta                   |
| ------- | ----------------------------------------------------------------------------------- | ----- | --------- | ----------------------------------- |
| IMAP    | mail.biosphere.pt                                                                   | 993   | SSL/TLS   | **Sim**: leitura e sincronização    |
| SMTP    | mail.biosphere.pt                                                                   | 465   | SSL/TLS   | **Sim**: envio                      |
| POP3    | mail.biosphere.pt                                                                   | 995   | SSL/TLS   | Não (IMAP preserva pastas e estado) |
| CalDAV  | https://mail.biosphere.pt:2080/calendars/gilberto.pires@biosphere.pt/calendar       | 2080  | HTTPS     | Fase 2 (e-Connecta Calendário)      |
| CardDAV | https://mail.biosphere.pt:2080/addressbooks/gilberto.pires@biosphere.pt/addressbook | 2080  | HTTPS     | Fase 2 (e-Connecta Contactos)       |

- Utilizador: o endereço completo `gilberto.pires@biosphere.pt`. Palavra-passe: a da conta de e-mail. Autenticação obrigatória em IMAP, POP3 e SMTP.
- As variantes sem SSL indicadas no mesmo e-mail (porta 2079, `http://`) **não serão usadas**.
- O certificado de `mail.biosphere.pt` não pôde ser verificado a partir do ambiente do Claude (a rede de saída bloqueia estas portas). Verificar no primeiro teste de ligação; o e-Connecta recusa a ligação se o certificado for inválido.

## Superhuman e a conta Biosphere

**Resposta curta: não é possível adicionar a Biosphere diretamente ao Superhuman.** O Superhuman só liga contas Google (Gmail/Workspace) e Microsoft (Outlook/365). Não tem configuração manual IMAP/SMTP, por isso os dados acima não têm onde ser introduzidos.

Fontes: página de produto ("Built for teams that use Gmail or Outlook", https://superhuman.com/mail); artigo Alias (https://help.superhuman.com/hc/en-us/articles/46005743269901-Alias).

### Contorno possível (não recomendado como solução final)

1. No cPanel da Biosphere, criar um reencaminhamento de `gilberto.pires@biosphere.pt` para a conta Gmail.
2. No Gmail (web), em Definições → Contas → "Enviar e-mail como", adicionar `gilberto.pires@biosphere.pt` com SMTP `mail.biosphere.pt`, porta 465, SSL. (A Google desligou a importação por POP e o Gmailify em 2026, mas isso não afeta o "Enviar e-mail como". Confirmar no teste.)
3. No Superhuman, o endereço aparece como alias da conta Gmail (Cmd/Ctrl+Shift+F para trocar o remetente). O artigo de ajuda diz que só contas Gmail permitem escolher o alias; nas contas Outlook isso não é possível.

Limitações do contorno: as mensagens são cópias reencaminhadas. Pastas, estado de leitura e "Enviados" da Biosphere não ficam sincronizados, e as respostas ficam guardadas no Gmail, não no servidor da Biosphere.

Fontes: https://9to5google.com/2026/01/23/gmail-gmailify-pop-shutting-down/

### Consequência para o e-Connecta

Confirma a decisão S13 e a secção 4.1 do documento geral v1.2: o e-Connecta liga a Biosphere (e o Grupo Lampreia) por IMAP/SMTP nativo, com pastas, estado e "Enviados" sincronizados no próprio servidor.

## Nota sobre a conta Gmail

Confirmado pelo Gilberto em 16/11/2026: o endereço é `gil.tangara@gmail.com`, sem acento. O documento geral foi corrigido.
