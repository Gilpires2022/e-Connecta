# ClickUp — Notas de desempenho

## O que as fontes públicas dizem

- **Lentidão é a queixa n.º 1**: na Capterra, 78 % das avaliações que falam de desempenho são negativas (lentidão, bloqueios e esperas em projetos grandes). A app móvel tem relatos de 15–20 s para carregar atualizações.
- **Gantt reconstruído em 2026**: o próprio ClickUp anunciou um motor Gantt até 3× mais rápido em projetos com muitas dependências, o que confirma que este era um ponto fraco.
- **Seletor de menções 4× mais rápido** (notas 4.09, out/2026).
- **API**: 100 pedidos/min por token nos planos Free a Business, 1 000 no Business Plus, 10 000 no Enterprise; resposta HTTP 429 com cabeçalhos `X-RateLimit-*`.
- **Offline limitado**: só leitura de tarefas já abertas e criação de tarefas novas.

## Lições para o e-Connecta

1. **Orçamento de desempenho desde o MVP.** O excesso de configuração (ClickApps, campos, vistas sobre tudo) é a causa provável da lentidão. O e-Connecta deve ter metas medidas em CI.
2. **Paginação e virtualização** na Lista e no Kanban; nunca carregar todas as tarefas de um espaço.
3. **Atualizações otimistas**: arrastar no Kanban ou mudar estado aplica-se na interface antes da confirmação do servidor, com reversão em caso de erro.
4. **Tempo real por WebSockets** (já decidido) só com deltas, não com recarregamento de listas.
5. **Dependências e recorrência calculadas em BullMQ**, fora do pedido do utilizador.
6. **Importação via API respeita o limite** de 100 pedidos/min (filas com espera e retoma).

## Testes propostos

| Cenário                                            | Meta                       | Observação                       |
| -------------------------------------------------- | -------------------------- | -------------------------------- |
| Abrir Lista com 2 000 tarefas                      | < 1 s até primeira pintura | Virtualização                    |
| Mover cartão no Kanban                             | < 100 ms na interface      | Atualização otimista             |
| Criar tarefa a partir de e-mail                    | < 2 s com anexos até 25 MB | Anexos copiados em segundo plano |
| Gerar próxima instância recorrente                 | < 5 s após concluir        | Job BullMQ                       |
| Pesquisa global com 50 000 e-mails e 5 000 tarefas | < 500 ms                   | PostgreSQL FTS                   |
