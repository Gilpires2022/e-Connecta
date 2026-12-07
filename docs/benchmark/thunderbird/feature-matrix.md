# Thunderbird — Matriz de funcionalidades

Legenda de evidência: **D** = documentação oficial (support.mozilla.org, wiki, notas de versão, blog); **S** = fonte secundária (Wikipédia, imprensa); **N** = não verificado nesta ronda.

| Função | No Thunderbird | Evidência | Requisito e-Connecta | Prioridade |
|---|---|---|---|---|
| IMAP com TLS | Sim | S | IMAP sobre TLS implícito (993); STARTTLS só se obrigatório | MVP |
| SMTP com TLS | Sim | S | SMTP 465 (TLS) preferido; 587 STARTTLS como alternativa | MVP |
| POP3 | Sim | S | Não suportar no MVP | Não adotar |
| Configuração automática | Cascata local → autoconfig → ISPDB → heurística → manual | D | Cascata própria: autoconfig do domínio (HTTPS primeiro) → heurística `mail.`/domínio → manual | MVP |
| OAuth 2.0 no browser + PKCE | Sim (153) | D | OAuth com PKCE, validação de issuer, browser do sistema no desktop | MVP |
| Exchange EWS | Sim (153 ESR) | D | Não necessário (Microsoft desliga EWS a partir de out/2026) | Não adotar |
| Microsoft Graph (e-mail) | 154+, só Microsoft 365, só e-mail | D | Graph para Hotmail e IPBeja; validar suporte a contas pessoais Outlook.com | MVP |
| Migrar conta entre protocolos | Não | D | Permitir trocar protocolo mantendo dados locais | Fase 2 |
| Exceções de certificado | Sim | D | **Nunca**. Erro explicativo e bloqueio | MVP (regra) |
| Mensagens de erro TLS específicas | Corrigido na 153 | D | Erro distinto para nome, expiração, cadeia, revogação | MVP |
| OCSP | Sim, por defeito quando indicado | D | Verificar revogação (OCSP/stapling) | MVP |
| Assinatura por conta | Sim | D | Sim (secção 6, v1.2) | MVP |
| Assinatura por identidade (vários remetentes na mesma conta) | Sim | D | Modelo `EmailSignature` por endereço/identidade | MVP |
| Assinatura HTML com imagens | Sim; incorporada ou por URL | D | HTML sanitizado, imagens incorporadas (CID) por defeito | MVP |
| Posição da assinatura em respostas | Configurável | D | Configurável por conta; defeito acima da citação | MVP |
| Assinatura distinta para novo/resposta/encaminhar | N | N | Sim (secção 5 do documento geral) | MVP |
| Conteúdo remoto bloqueado | Por defeito | D | Não: descarregado automaticamente pelo servidor na receção (ADR-002) | MVP |
| Exceções de conteúdo remoto | Mensagem, site, remetente | D | Inverso: bloqueio opcional por remetente; pixels e spam bloqueados | MVP |
| Pastas unificadas | Sim; cor por conta (153) | D | Caixa unificada com cor/etiqueta de conta | MVP |
| Pesquisa global indexada | Sim | D | PostgreSQL FTS (MVP); índice local no desktop depois | MVP |
| Pastas virtuais (pesquisas guardadas) | Sim | S | "Vistas" guardadas | Fase 2 |
| Recibos de leitura (MDN) | Pedir/responder com opções | D | Responder: "perguntar" por defeito; pedir: opcional | Fase 2 |
| OpenPGP | Nativo (RNP) | S | Fora do MVP | Fase 2+ |
| CardDAV | Sim | S | Biosphere (futuro) | Fase 2 |
| CalDAV | Sim | S/N | Biosphere (futuro) | Fase 2 |
| Modo offline | Sim; Caixa de saída | D | Desktop: leitura offline e fila de envio | MVP (desktop) |
| Exportar .eml | N | N | Arquivo .eml no OneDrive | MVP |
| Snooze / follow-up / tarefas ligadas | Não nativo | N | Núcleo e-Connecta | MVP |
