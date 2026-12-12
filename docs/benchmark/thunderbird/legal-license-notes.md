# Thunderbird — Notas legais e de licença

| Campo                   | Registo                                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------------------- |
| **Licença do código**   | Mozilla Public License 2.0 (MPL-2.0)                                                            |
| **Marca**               | "Thunderbird", "Mozilla" e logótipos são marcas registadas; não cobertas pela MPL               |
| **Risco legal/licença** | Baixo para estudo e observação; médio se for copiado código para o e-Connecta sem cumprir a MPL |

## O que a MPL-2.0 implica (resumo, não é parecer jurídico)

- Copyleft **por ficheiro**: um ficheiro copiado ou modificado do Thunderbird continua sob MPL-2.0 e o seu código-fonte tem de ser disponibilizado a quem receber o binário.
- Ficheiros novos e independentes do e-Connecta podem ter a licença que o projeto escolher.
- Os avisos de licença e copyright existentes têm de ser mantidos.

## Decisão para este projeto

- **Estudar sim, copiar não.** O e-Connecta implementa a sua própria camada de e-mail. Se no futuro se quiser reutilizar algum ficheiro, regista-se aqui o ficheiro, a origem e a obrigação MPL antes de o incluir.
- Bibliotecas usadas pelo Thunderbird (ex.: RNP para OpenPGP) têm licenças próprias; avaliar caso a caso.
- A base ISPDB da Mozilla é pública; o e-Connecta pode consultar o padrão `autoconfig` dos próprios domínios, mas uso sistemático da ISPDB deve respeitar os termos do serviço da Mozilla. **Por defeito, não usar a ISPDB da Mozilla.**
- Não usar o nome ou logótipo Thunderbird na interface do e-Connecta, nem sugerir compatibilidade "oficial".

## Feito nesta análise

- Leitura de documentação pública oficial e notas de versão.
- Sem descarga nem cópia de código-fonte nesta ronda.
