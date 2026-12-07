# Thunderbird — Fluxos de utilização observados

Fluxos reconstruídos a partir da documentação pública oficial. Passos inferidos marcados como **(inferido)**.

## T1. Adicionar conta IMAP/SMTP (ex.: Biosphere, Grupo Lampreia)

1. Account Hub abre no primeiro arranque (153) ou via menu de contas.
2. Utilizador indica nome, endereço e palavra-passe.
3. Thunderbird procura a configuração por esta ordem:
   1. ficheiro local `isp/<domínio>.xml` (só para instalações empresariais);
   2. `autoconfig.<domínio>/mail/config-v1.1.xml` e depois `<domínio>/.well-known/autoconfig/mail/config-v1.1.xml`;
   3. base de dados da Mozilla (ISPDB) por HTTPS, enviando só o domínio, não o endereço;
   4. heurísticas: `imap.`, `smtp.`, `mail.` + domínio, portas comuns, teste de SSL e métodos de autenticação anunciados;
   5. configuração manual.
4. Mostra a proposta (servidor, porta, segurança, autenticação); o utilizador confirma ou ajusta.
5. Testa a ligação e grava; a palavra-passe vai para o gestor de credenciais, protegido pela palavra-passe principal se definida (política reforçada na 153).

**Nota e-Connecta:** para `mail.biosphere.pt` (cPanel) e `grupolampreia.com`, a heurística `mail.`/domínio é exatamente o que encontraria os servidores do documento geral.

## T2. Adicionar conta com OAuth 2.0 (Gmail, Microsoft)

1. Utilizador escreve o endereço.
2. Thunderbird deteta fornecedor com OAuth e abre o **browser predefinido** (153) para login.
3. Fluxo com PKCE; a resposta é validada (emissor obrigatório).
4. Tokens guardados localmente; a conta fica ativa.
5. Microsoft 365: escolha entre IMAP, EWS ou Graph (154+). Mudar de protocolo exige apagar e recriar a conta.

## T3. Certificado inválido (caso Grupo Lampreia)

1. Ao ligar, o servidor apresenta um certificado que não corresponde ao nome, expirou ou não é de autoridade confiável.
2. Thunderbird mostra alerta e oferece adicionar uma **exceção de segurança** para esse servidor. **(inferido do comportamento documentado de exceções de certificado; a 153 corrigiu mensagens que tratavam todos os erros TLS como "não confiável")**
3. Se aceite, o certificado passa a ser confiável para aquele servidor.

**Nota e-Connecta:** este é o passo que o e-Connecta **não** reproduz (secção 4.2, v1.2). Em vez de exceção, o e-Connecta mostra o motivo exato (nome, validade, cadeia) e sugere o nome de servidor coberto pelo certificado.

## T4. Configurar assinatura por conta/identidade

1. Definições da conta → conta ou identidade.
2. Escrever a assinatura no campo de texto (com ou sem "Usar HTML") **ou** escolher um ficheiro de texto/HTML.
3. Para imagens: criar a assinatura no compositor, inserir imagem, gravar como HTML e apontar para o ficheiro; opção "anexar esta imagem à mensagem" para incorporar em vez de referenciar por URL.
4. Em "Composição e endereçamento": escolher responder acima ou abaixo da citação e colocar a assinatura abaixo da resposta / acima da citação.

## T5. Ler mensagem com conteúdo remoto

1. Abrir mensagem com imagens remotas.
2. Barra de aviso: conteúdo remoto bloqueado para proteger a privacidade.
3. Opções: mostrar só nesta mensagem; permitir de um site; permitir de todos os sites da mensagem; permitir do remetente.
4. Exceções geridas em Definições → Privacidade e segurança.

## T6. Ver caixas de várias contas em conjunto

1. Modo de pastas "Unificadas".
2. Entrada, Enviados, etc. de todas as contas numa só pasta virtual.
3. Desde a 153, cada mensagem mostra cor da conta, com o nome da conta em tooltip.

## T7. Recibos de leitura (MDN)

1. Envio: opção para pedir recibo em todas as mensagens.
2. Receção de pedido: nunca enviar, permitir em alguns casos, ou "perguntar".
3. Recibos recebidos ficam na Entrada ou em Enviados.

## T8. Pesquisa global

1. Indexador global ativado em Definições avançadas.
2. Pesquisa em todas as contas a partir da barra de pesquisa; opcionalmente integra com a pesquisa do sistema (Windows Search / Spotlight).
