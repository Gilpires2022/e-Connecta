# Superhuman — Notas legais e de licença

| Campo                   | Registo                                                                    |
| ----------------------- | -------------------------------------------------------------------------- |
| **Licença**             | Produto comercial de código fechado                                        |
| **Risco legal/licença** | Médio se houver cópia de design ou textos; baixo para observação funcional |

## Feito nesta análise (permitido pela secção 1 (v1.2))

- Leitura de documentação pública oficial (centro de ajuda, blog, página de produto).
- Descrição de funcionalidades e fluxos por palavras próprias.

## Não feito (proibido pela secção 1 (v1.2))

- Sem cópia de código, ícones, ilustrações, capturas de ecrã ou textos de interface.
- Sem acesso a APIs internas, sem inspeção de tráfego, sem scraping.
- Sem criação de conta nem uso de período de teste nesta ronda.

## Cuidados para a implementação

- **Nomes**: não usar "Split Inbox", "Remind Me", "Instant Reply", "Instant Intro", "Superhuman Command" ou "Superhuman AI" na interface do e-Connecta. Usar nomes próprios (ex.: "Vistas", "Adiar", "Resposta rápida", "Comando").
- **Atalhos**: atalhos de uma tecla (C, R, F, E...) são convenções comuns em clientes de e-mail; ainda assim, definir o mapa do e-Connecta de forma independente e documentar a origem de cada escolha.
- **Read statuses**: rastrear aberturas de destinatários implica tratamento de dados pessoais de terceiros. No contexto RGPD/ePrivacy deve ser avaliado antes de qualquer implementação; por defeito, não implementar.
- **IA**: se adotada, documentar fornecedor, retenção e base legal; consentimento explícito e granular (secção 12 do documento geral v1.2).
- **Afiliação**: nenhuma comunicação do e-Connecta deve sugerir equivalência ou afiliação ao Superhuman.
