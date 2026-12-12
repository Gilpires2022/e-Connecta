# ClickUp — Notas legais e de licença

| Campo                   | Registo                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Licença do código**   | Proprietária (software fechado, Mango Technologies, Inc.)                                                           |
| **Marca**               | "ClickUp" e logótipos são marcas; não podem ser copiadas, imitadas ou usadas sem autorização escrita (Termos, §4.9) |
| **Risco legal/licença** | Baixo para estudo de documentação pública; alto se houver cópia de interface, textos ou acesso automatizado à app   |

## O que os Termos de Serviço proíbem (resumo, não é parecer jurídico)

- Descompilar, desmontar ou fazer engenharia reversa do serviço (§1.5).
- Rastrear, fazer scraping ou aceder a conteúdo por meios automáticos sem consentimento (§3.9, §4.13).
- Usar a API privada, ou a API com clientes não autorizados (§2.2, §4.13(e)).
- Copiar, reproduzir ou republicar conteúdo do ClickUp (§4.3).
- Sugerir falsamente uma associação ao ClickUp (§2.1).

## Decisão para este projeto

- **Só documentação pública, lida manualmente.** Nesta ronda não se instalou nem se inspecionou a app 3.5.402, não se fez scraping e não se usou a API.
- Os nomes de funções genéricas (lista, quadro, dependência, recorrência) são conceitos comuns da área; o e-Connecta usa nomes próprios em português e o seu próprio design.
- Não reproduzir a interface, ícones, cores, textos de ajuda nem nomes próprios do ClickUp ("ClickApps", "Everything", "Brain", "Super Agents").
- **Importação futura** (Fase 3): só pela API pública v2, com token do próprio utilizador, respeitando os [Termos de Programador](https://clickup.com/terms/developer-terms) e os limites de pedidos. Rever esses termos antes de implementar.
- Não usar o nome ou logótipo ClickUp na interface do e-Connecta, salvo para identificar a origem numa importação ("Importar do ClickUp"), o que é uso descritivo; confirmar antes de lançar.

## Feito nesta análise

- Leitura do centro de ajuda, notas de versão, documentação da API e Termos de Serviço.
- Sem descarga, instalação ou cópia de código ou imagens.
