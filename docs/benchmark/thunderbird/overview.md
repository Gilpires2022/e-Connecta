# Thunderbird — Visão geral

| Campo                  | Registo                                                                                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Produto**            | Mozilla Thunderbird (desktop; também Android, iOS em desenvolvimento)                                                                                              |
| **Versão/Data**        | 153.0esr (22/07/2026), 153.0.3 / 153.0.3esr (11/08/2026); suporte Microsoft Graph a partir da 154 (canal Release). Consultado em 2026-10-14                        |
| **Fonte**              | Notas de versão, base de conhecimento support.mozilla.org, wiki.mozilla.org, blog oficial, Wikipédia, imprensa técnica. Lista no fim                               |
| **Objetivo analisado** | IMAP/SMTP, configuração automática de contas, OAuth, certificados/TLS, assinaturas por identidade, pastas unificadas, conteúdo remoto, pesquisa e múltiplas contas |
| **Fluxos observados**  | Ver [user-flows.md](user-flows.md)                                                                                                                                 |
| **Funcionalidades**    | Ver [feature-matrix.md](feature-matrix.md)                                                                                                                         |
| **Responsável**        | Claude (pesquisa documental), revisão por Gilberto                                                                                                                 |

## Resumo

O Thunderbird é o cliente de e-mail open source (MPL-2.0) de referência para compatibilidade com servidores reais. Mantido pela MZLA Technologies (subsidiária da Mozilla Foundation), suporta POP, IMAP e SMTP com TLS, OAuth 2.0, CardDAV, CalDAV, OpenPGP nativo e, desde 2025–2026, Microsoft Exchange via EWS (ESR 153) e Microsoft Graph (154+, só e-mail, só Microsoft 365).

Para o e-Connecta interessa sobretudo como **requisito técnico de compatibilidade**: é o cliente que o Gilberto já usa para as contas Lampreia e Biosphere, e foi nele que apareceu o alerta de certificado inválido do Grupo Lampreia (secção 4.2 do documento geral v1.2).

## Pontos fortes

- Configuração automática de contas em cascata (ficheiro local → autoconfig do fornecedor → base de dados da Mozilla (ISPDB) → heurísticas de nomes/portas → manual).
- OAuth 2.0 no browser predefinido, com PKCE (Gmail, Yahoo/AOL) e verificação do emissor (issuer) desde a 153.
- Assinaturas por conta **e por identidade**, em texto, HTML ou ficheiro, com posição configurável em respostas.
- Conteúdo remoto bloqueado por defeito, com exceções por mensagem, site ou remetente.
- Pastas unificadas com indicador de cor por conta (153).
- Pesquisa global com indexador local.
- Gestão de certificados, OCSP e dispositivos de segurança.
- Lições públicas sobre arquitetura de protocolos: com uma camada de protocolo bem desenhada, a sincronização Graph levou ~4 meses contra ~11 com EWS.

## Limitações (relevantes para o e-Connecta)

- Permite **exceções de certificado** (o utilizador aceita um certificado inválido). O e-Connecta não o fará.
- Base de dados local antiga; a própria equipa anunciou reescrita em 2026 por estabilidade e desempenho com arquivos grandes.
- Não migra uma conta entre protocolos (ex.: EWS → Graph obriga a recriar a conta).
- Graph no Thunderbird só cobre e-mail de contas Microsoft 365; calendário e contactos via Exchange ainda em falta.
- Sem tarefas ligadas a e-mails, sem arquivo automático em OneDrive, sem snooze/follow-up nativos.
- Desfazer envio e envio agendado nativos não confirmados nesta ronda (existe "Enviar mais tarde" para a Caixa de saída e extensões de terceiros).

## Fontes consultadas (2026-10-14)

- Notas de versão 153.0esr: https://www.thunderbird.net/en-US/thunderbird/153.0esr/releasenotes/
- Blog: suporte Microsoft Graph: https://blog.thunderbird.net/2026/09/thunderbird-desktop-new-protocol-support-microsoft-graph-api/
- Assinaturas: https://support.mozilla.org/en-US/kb/signatures
- Conteúdo remoto: https://support.mozilla.org/kb/remote-content-in-messages
- Definições avançadas (recibos, certificados, OCSP, indexação): https://support.mozilla.org/en-US/kb/advanced-panel-settings-in-thunderbird
- Configuração automática: https://wiki.mozilla.org/Tb:Autoconfiguration
- Wikipédia (licença, versões, protocolos): https://en.wikipedia.org/wiki/Mozilla_Thunderbird
- heise, planos 2026: https://www.heise.de/en/news/What-Thunderbird-users-can-expect-in-2026-database-overhaul-and-iOS-app-11120751.html
