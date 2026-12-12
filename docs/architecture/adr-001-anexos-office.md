# ADR-001 — Abrir e pré-visualizar anexos (Office, txt, html)

- **Estado:** Aceite, alinhado com o documento geral v1.2 (secção 10)
- **Âmbito:** e-Connecta Mail (anexos recebidos) e e-Connecta Drive

## Requisito

Ler e abrir anexos `.docx`, `.xlsx`, `.pptx`, `.txt`, `.html`, `.pdf`, `.csv` e imagens, com integração com o Microsoft Office. Os formatos antigos `.doc`, `.xls` e `.ppt` ficam apenas para descarregar e abrir externamente no MVP (v1.2).

## Decisão

Há três níveis. O e-Connecta usa sempre o primeiro que estiver disponível.

### 1. Abrir no Office (edição completa)

| Plataforma          | Como                                                                                                                                                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Desktop (Tauri)** | O anexo é gravado na cache da app e aberto com a aplicação predefinida do sistema (Word, Excel ou PowerPoint instalados), através do plugin oficial `opener` do Tauri. Também há "Guardar como" e "Abrir localização do ficheiro".    |
| **Web**             | O anexo é enviado para o OneDrive em `Correio/<conta>/Anexos/`, pasta que já faz parte do arquivo (secção 9 da v1.2), e aberto no Office para a web através do `webUrl` do item. Funciona com a conta pessoal `gilpires@hotmail.com`. |

### 2. Pré-visualização dentro do e-Connecta (sem sair da app)

| Formato                      | Motor principal                                                                                                                              | Alternativa sem Microsoft                      |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| docx                         | Graph: `GET /me/drive/items/{id}/content?format=pdf`, mostrado com pdf.js                                                                    | `docx-preview` (Apache-2.0)                    |
| xlsx                         | SheetJS Community Edition (Apache-2.0), em tabela HTML, só leitura                                                                           | Graph `format=pdf` para impressão fiel         |
| pptx                         | Graph `format=pdf` (diapositivos em PDF)                                                                                                     | Sem pré-visualização local (mostra só "Abrir") |
| csv                          | Leitura local em tabela (SheetJS / parser CSV)                                                                                               | —                                              |
| doc, xls, ppt                | **MVP: sem pré-visualização**, só descarregar e abrir externamente (v1.2). Fase 2: Graph `format=pdf`                                        | —                                              |
| docm, xlsm, pptm             | Assinalados como "contém macros". Pré-visualização sem macros; o e-Connecta nunca as executa                                                 | —                                              |
| Protegidos por palavra-passe | Sem pré-visualização; abertos externamente (v1.2)                                                                                            | —                                              |
| txt                          | Leitura local com deteção de codificação (UTF-8, Windows-1252, ISO-8859-1)                                                                   | —                                              |
| html                         | DOMPurify (Apache-2.0/MPL-2.0) e `iframe` com `sandbox`, sem scripts e com imagens tratadas como no [ADR-002](adr-002-imagens-na-rececao.md) | —                                              |
| pdf                          | pdf.js (Apache-2.0)                                                                                                                          | —                                              |

A conversão para PDF pelo Graph aceita docx, pptx, xlsx e também os formatos antigos (previstos para a Fase 2). Funciona com OneDrive pessoal e empresarial, com a permissão delegada `Files.Read`. Fonte: https://learn.microsoft.com/en-us/graph/api/driveitem-get-content-format

### 3. Descarregar

Está sempre disponível e grava o original sem alterações.

## Segurança

- Nada é executado automaticamente. O e-Connecta nunca executa macros; os ficheiros `.docm`, `.xlsm` e `.pptm` mostram um aviso antes de abrir no desktop.
- Os ficheiros com extensão perigosa (`.exe`, `.js`, `.vbs`, `.bat`, `.scr`, `.lnk`, `.iso`...) não têm botão "Abrir", só "Descarregar", acompanhado de um aviso.
- O tipo real do ficheiro é verificado pela assinatura binária e não só pela extensão.
- Limites (v1.2): pré-visualização automática até 25 MB; anexo até 50 MB; e-mail até 75 MB.
- Na web, as pré-visualizações são servidas num domínio separado (sandbox), para isolar o conteúdo do e-mail da sessão do e-Connecta.
- A cache local do desktop é limpa por política de retenção (por defeito, 30 dias).

## Permissões Microsoft necessárias

`Files.ReadWrite` (delegada), que já está prevista para o arquivo no OneDrive. Não é pedido `Files.ReadWrite.All`.

## Consequências

- Sem Microsoft ligada, a pré-visualização de pptx não está disponível, mas o botão "Abrir" no desktop continua a funcionar.
- A conversão pelo Graph envia o ficheiro para o OneDrive do utilizador. Isto é coerente com o arquivo já planeado, e nenhum serviço de terceiros adicional recebe ficheiros.
- Licenças: todas as bibliotecas escolhidas são permissivas (Apache-2.0, MPL-2.0, BSD). Ficam registadas em `docs/security/` quando o repositório existir.
