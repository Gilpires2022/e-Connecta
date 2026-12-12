# Superhuman — Notas de desempenho

## O que a fonte pública afirma

- O blog oficial (2022-07-21) apresenta o produto como "the fastest email experience ever made" e afirma que os utilizadores processam a caixa "cerca de duas vezes mais depressa".
- A página de produto afirma poupança de "4 horas por pessoa por semana" e que o autocorretor aumenta a velocidade de escrita em 30–50%.
- **Nenhuma fonte consultada descreve a técnica** (cache, pré-carregamento, modo offline, metas de latência). São alegações de marketing, sem metodologia publicada.

## Leitura para o e-Connecta

A velocidade percebida vem sobretudo de:

1. **Zero idas ao rato**: atalhos para tudo e paleta de comandos.
2. **Menos decisões por mensagem**: divisões orientadas a ação, snooze e follow-up retiram itens da vista.
3. **Menos escrita**: snippets, respostas instantâneas e IA.

## Metas propostas para o e-Connecta (a validar em testes próprios)

| Métrica                               | Meta inicial      | Como medir                                       |
| ------------------------------------- | ----------------- | ------------------------------------------------ |
| Abrir conversa já sincronizada        | < 100 ms          | Cache local (IndexedDB na web, SQLite no Tauri)  |
| Passar à conversa seguinte            | < 50 ms           | Pré-carregar a próxima mensagem                  |
| Abrir paleta de comandos              | < 50 ms           | Índice de ações em memória                       |
| Pesquisa local por remetente/assunto  | < 300 ms          | Índice local + fallback ao servidor              |
| Ação otimista (arquivar, marcar lida) | Feedback imediato | UI otimista + fila de sincronização com reversão |

Estas metas são proposta do benchmark, não números do Superhuman.
