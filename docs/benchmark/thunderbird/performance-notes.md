# Thunderbird — Notas de desempenho

## O que as fontes públicas dizem

- **Base de dados local**: a equipa anunciou para 2026 uma modernização de fundo da base de dados do desktop, usada "há décadas", com objetivos de estabilidade, desempenho e escalabilidade, sobretudo com arquivos grandes (heise). Sem números publicados.
- **Cabeçalhos IMAP**: a 153 corrigiu um erro em que os cabeçalhos eram descarregados de novo a cada arranque.
- **Migração de perfis IMAP antigos**: a 153 corrigiu um caso em que a migração podia apagar ficheiros da Entrada.
- **Arquitetura de protocolos**: sincronização básica EWS levou ~11 meses; Graph ~4 meses, graças ao investimento prévio numa arquitetura extensível. A equipa espera reutilizá-la para JMAP.
- **JMAP**: apontado como mais eficiente que IMAP clássico para sincronização em móveis.

## Lições para o e-Connecta

1. **Camada de protocolo única.** `packages/mail-core` deve definir uma interface comum (listar pastas, sincronizar delta, obter mensagem, enviar, mover, marcar) com adaptadores Graph, Gmail API e IMAP/SMTP. A lição do Thunderbird é que esta abstração reduz drasticamente o custo de cada novo protocolo.
2. **Sincronização incremental desde o início.** Usar `UIDVALIDITY`/`UIDNEXT` e, se o servidor suportar, `CONDSTORE`/`QRESYNC` no IMAP; `deltaLink` no Graph; `historyId` na Gmail API. Nunca re-descarregar cabeçalhos já conhecidos.
3. **Migrações de dados defensivas.** Nenhuma migração apaga dados locais sem cópia verificada.
4. **Índice pensado para volume.** PostgreSQL com índices de pesquisa de texto completo no servidor (decidido na v1.2 para o MVP); índice local no desktop numa fase posterior.

## Testes propostos

| Cenário                                                         | Meta                          | Observação                            |
| --------------------------------------------------------------- | ----------------------------- | ------------------------------------- |
| Primeira sincronização IMAP de 10 000 mensagens (só cabeçalhos) | < 2 min                       | Contra Biosphere numa conta de teste  |
| Sincronização incremental sem alterações                        | < 2 s                         | Nada descarregado além de estado      |
| Reinício da app                                                 | 0 cabeçalhos re-descarregados | Regressão do erro corrigido no TB 153 |
