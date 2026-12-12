# Thunderbird — Decisões e-Connecta

Estado: **aceite** (14/10/2026), alinhado com o documento geral v1.2.

| #   | Ideia observada                                              | Decisão e-Connecta                                                                                                                                                                                                                  | Backlog / fase           |
| --- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| T1  | Configuração automática em cascata                           | **Adaptar**: `autoconfig.<domínio>` e `.well-known` (HTTPS primeiro; HTTP só se o conteúdo for depois validado por ligação TLS), heurística `mail.`/`imap.`/`smtp.`, manual. Sem ISPDB da Mozilla                                   | E-mail (MVP)             |
| T2  | OAuth no browser do sistema com PKCE e verificação de issuer | **Adotar** para Microsoft e Google, na web e no Tauri                                                                                                                                                                               | E-mail (MVP)             |
| T3  | Exceções de certificado                                      | **Rejeitar**. Sem botão "aceitar mesmo assim". Erro detalhado e sugestão do nome de servidor coberto pelo certificado                                                                                                               | E-mail (MVP, regra §4.2) |
| T4  | Erros TLS distintos                                          | **Adotar**: nome não corresponde, expirado, cadeia incompleta, autoassinado, revogado                                                                                                                                               | E-mail (MVP)             |
| T5  | Assinatura por conta e identidade, texto/HTML/ficheiro       | **Adotar e alargar**: modelo por endereço com variantes para novo, resposta, resposta a todos e encaminhamento (secção 6, v1.2)                                                                                                     | E-mail (MVP)             |
| T6  | Posição da assinatura em respostas                           | **Adotar**: por defeito acima da citação; configurável por conta                                                                                                                                                                    | E-mail (MVP)             |
| T7  | Imagens da assinatura incorporadas                           | **Adotar**: selos ANBIMA, Grupo Lampreia e New Holland como imagens incorporadas (CID) e otimizadas                                                                                                                                 | E-mail (MVP)             |
| T8  | Conteúdo remoto bloqueado com exceções                       | **Não adotar o bloqueio**: as imagens são descarregadas automaticamente pelo servidor na receção, e só pixels de rastreio e spam ficam bloqueados ([ADR-002](../../architecture/adr-002-imagens-na-rececao.md), pedido do Gilberto) | E-mail (MVP)             |
| T9  | Pastas unificadas com cor por conta                          | **Adotar**: cor e etiqueta de conta em cada linha da caixa unificada                                                                                                                                                                | E-mail (MVP)             |
| T10 | Pesquisa global indexada                                     | **Adotar**: PostgreSQL Full-Text Search no MVP (v1.2); índice local no desktop numa fase posterior                                                                                                                                  | MVP                      |
| T11 | Recibos de leitura com "perguntar"                           | **Fase 2**, com "perguntar" por defeito                                                                                                                                                                                             | Fase 2                   |
| T12 | Uma conta = um protocolo fixo                                | **Melhorar**: permitir trocar de protocolo sem perder dados locais                                                                                                                                                                  | Fase 2                   |
| T13 | Camada de protocolos extensível (lição EWS → Graph)          | **Adotar como princípio de arquitetura** de `packages/mail-core`                                                                                                                                                                    | Fundação (MVP)           |
| T14 | EWS                                                          | **Não adotar** (descontinuado pela Microsoft a partir de out/2026)                                                                                                                                                                  | —                        |

## Requisitos técnicos de compatibilidade derivados

- **RQ-TB-01** IMAP: suportar `IDLE`, `UIDPLUS`, `MOVE`, `CONDSTORE`/`QRESYNC` quando anunciados; degradar com elegância quando não.
- **RQ-TB-02** TLS 1.2+ obrigatório; validação de nome, cadeia, validade e revogação. Sem exceções manuais.
- **RQ-TB-03** SMTP: 465 TLS implícito preferido; 587 STARTTLS só com `STARTTLS` obrigatório (sem queda para texto simples).
- **RQ-TB-04** MIME: ler `multipart/alternative`, `multipart/related` (imagens CID), `multipart/mixed`, codificações `quoted-printable` e `base64`, cabeçalhos RFC 2047 e nomes de anexos RFC 2231.
- **RQ-TB-05** Guardar mensagens originais em formato RFC 5322 para exportar `.eml` sem perdas (backlog OneDrive).
- **RQ-TB-06** Credenciais IMAP/SMTP cifradas; no desktop, no cofre do sistema operativo.
- **RQ-TB-07** Sincronização incremental sem re-descarregar cabeçalhos conhecidos.

## Ação imediata sugerida (validação SMTP Lampreia)

Validar o certificado de `grupolampreia.com` nas portas 993 e 465 a partir de uma máquina do Gilberto (ou com autorização, a partir daqui) e registar: nome no certificado, emissor, validade. Se o certificado cobrir outro nome (ex.: o do alojamento), esse é o servidor a usar.

| Campo           | Registo                                 |
| --------------- | --------------------------------------- |
| **Responsável** | Claude (proposta), Gilberto (aprovação) |
| **Data**        | 2026-10-14                              |
