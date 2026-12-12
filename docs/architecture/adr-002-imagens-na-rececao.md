# ADR-002 — Imagens recebidas por e-mail

- **Estado:** Aceite (14/10/2026). O Gilberto pediu explicitamente para não bloquear imagens, o que altera as secções 5, 11, 12 e 16 do documento geral v1.2.
- **Histórico:** a v1.2 previa bloquear as imagens remotas por padrão; essa regra foi substituída por esta decisão.

## Decisão

Todas as imagens aparecem automaticamente. As imagens remotas são descarregadas pelo servidor do e-Connecta quando o e-mail chega, e não pelo dispositivo do utilizador quando o abre.

| Tipo de imagem          | Na receção                                                                                                                                  | Ao abrir o e-mail                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Anexada**             | Descarregada, com metadados, MIME, tamanho e SHA-256 registados, miniatura criada e cópia arquivada no OneDrive (`Correio/<conta>/Anexos/`) | Mostrada; pode ser vista, descarregada ou associada a uma tarefa ou projeto |
| **Incorporada (CID)**   | Extraída do MIME e guardada; as referências `cid:` são resolvidas                                                                           | Mostrada sem servidor externo; arquivada com o `.eml`                       |
| **Remota (http/https)** | Descarregada pela tarefa BullMQ `mail.images.fetch` e guardada pelo hash, com o HTML a apontar para `/media/<hash>`                         | Mostrada logo, sem aviso nem clique, a partir da cópia do e-Connecta        |

### Exceções (para manter a privacidade sem esconder nada visível)

- **Pixels de rastreio** (imagens de 1×1 ou domínios de listas públicas de rastreadores) não são descarregados. São invisíveis, por isso não se perde nada. A opção pode ser desligada.
- **E-mails em spam ou lixo** não têm imagens descarregadas, para não confirmar o endereço a quem envia spam. Ficam disponíveis com um clique.
- **Por remetente:** o utilizador pode bloquear as imagens de um remetente específico, se quiser.

### O que o remetente consegue saber

Quando a imagem é descarregada, quem a pede é o servidor do e-Connecta. O remetente fica a saber que o e-mail _chegou_, mas não quando foi _lido_, nem o IP, a localização ou o dispositivo do utilizador. É o mesmo modelo do proxy de imagens do Gmail.

### Tipos aceites

JPEG, PNG, GIF, WebP, HEIC/HEIF (convertidos em JPEG para a web) e SVG sanitizado (sem scripts, sem `on*`, sem `<foreignObject>`, sem referências externas).

### Proteções técnicas

- O tipo real é validado pela assinatura binária, além do MIME e da extensão.
- Só `http`/`https`; IPs privados ou locais recusados (SSRF); máximo de 3 redirecionamentos.
- Limites: 10 MB por imagem remota, 50 imagens remotas por mensagem, 15 s por pedido; anexo 50 MB e e-mail 75 MB (v1.2).
- As falhas ficam registadas e são repetidas até 3 vezes; se continuarem a falhar, o e-mail mostra um botão para tentar de novo.
- O HTML é sanitizado e mostrado em `iframe sandbox`, sem scripts nem iframes.
- No desktop, as imagens ficam também na cache local para leitura offline.

### Retenção

As imagens remotas seguem a vida da mensagem: são apagadas 30 dias depois de a mensagem ser eliminada, se nenhuma outra mensagem as usar. A mensagem original em `.eml` no OneDrive não é alterada.

## Consequências

- Os e-mails abrem completos e logo, mesmo offline no desktop.
- O armazenamento aumenta (estimado em 1 a 5 GB por ano para as 5 contas, a validar em uso real).
- Os remetentes podem saber que o e-mail chegou, mas não que foi lido.
