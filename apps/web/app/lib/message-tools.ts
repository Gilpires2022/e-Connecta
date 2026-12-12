/**
 * Ajudas para o texto das mensagens recebidas (mostrado num iframe sem scripts):
 * - links clicáveis, que abrem sempre num separador novo do navegador;
 * - impressão só da mensagem aberta (cabeçalhos + texto), sem o resto da página.
 */

const URL_RE =
  /\b((?:https?:\/\/|www\.)[^\s<>"']+[^\s<>"'.,;:!?)\]}])|\b([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/gi;

/** Só abre endereços seguros (nada de javascript: e afins). */
function safeHref(href: string): string | null {
  try {
    const u = new URL(href, window.location.href);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}

/** Transforma endereços escritos como texto (https://…, www.…, nome@dominio) em links. */
function linkifyText(doc: Document) {
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.parentElement?.closest('a, style, script, textarea')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const t = walker.currentNode as Text;
    URL_RE.lastIndex = 0;
    if (URL_RE.test(t.data)) nodes.push(t);
  }
  for (const t of nodes) {
    const frag = doc.createDocumentFragment();
    let last = 0;
    URL_RE.lastIndex = 0;
    for (let m = URL_RE.exec(t.data); m; m = URL_RE.exec(t.data)) {
      const text = m[0];
      const href = m[1] ? (/^www\./i.test(text) ? `https://${text}` : text) : `mailto:${text}`;
      frag.append(t.data.slice(last, m.index));
      const a = doc.createElement('a');
      a.href = href;
      a.textContent = text;
      frag.append(a);
      last = m.index + text.length;
    }
    frag.append(t.data.slice(last));
    t.replaceWith(frag);
  }
}

/**
 * Liga os links do texto da mensagem: ficam clicáveis e abrem num separador novo
 * (target=_blank, rel=noopener). O clique é tratado pela própria página do e-Connecta,
 * por isso funciona sempre, mesmo com o iframe fechado a scripts.
 */
export function wireLinks(doc: Document | null | undefined) {
  if (!doc?.body || doc.body.dataset.linksWired) return;
  doc.body.dataset.linksWired = '1';
  linkifyText(doc);
  doc.querySelectorAll('a[href]').forEach((a) => {
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
    if (!a.getAttribute('title')) a.setAttribute('title', a.getAttribute('href') ?? '');
  });
  doc.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a) return;
    const raw = a.getAttribute('href') ?? '';
    if (raw.startsWith('#')) return; // âncora dentro da própria mensagem
    e.preventDefault();
    const href = safeHref(raw);
    if (!href) return;
    if (href.startsWith('mailto:') || href.startsWith('tel:')) {
      window.location.href = href;
      return;
    }
    window.open(href, '_blank', 'noopener,noreferrer');
  });
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface PrintHeader {
  subject: string;
  from: string;
  to: string;
  cc?: string;
  date: string;
  account?: string;
  attachments?: string[];
}

/**
 * Imprime só a mensagem: assunto, De, Para, Cc, data, anexos e o texto.
 * Usa um iframe escondido (sem scripts) e abre a janela de impressão do navegador.
 */
export function printMessage(h: PrintHeader, bodyFrame: HTMLIFrameElement | null): void {
  const bodyHtml = bodyFrame?.contentDocument?.body?.innerHTML ?? '';
  const origin = window.location.origin;
  const rows: [string, string | undefined][] = [
    ['De', h.from],
    ['Para', h.to],
    ['Cc', h.cc],
    ['Data', h.date],
    ['Conta', h.account],
    ['Anexos', h.attachments?.length ? h.attachments.join(', ') : undefined],
  ];
  const head = rows
    .filter(([, v]) => v)
    .map(([k, v]) => `<tr><th>${k}:</th><td>${esc(v!)}</td></tr>`)
    .join('');
  const html = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${origin} data:; style-src 'unsafe-inline'; font-src data:;">
<title>${esc(h.subject || 'Mensagem')}</title>
<style>
@page{margin:15mm}
body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:13px;line-height:1.5;color:#111;margin:0;word-wrap:break-word;overflow-wrap:anywhere}
h1{font-size:18px;margin:0 0 8px}
.hdr{border-collapse:collapse;margin-bottom:10px}
.hdr th{text-align:left;vertical-align:top;padding:1px 10px 1px 0;color:#555;font-weight:600;white-space:nowrap}
.hdr td{padding:1px 0}
hr{border:0;border-top:1px solid #999;margin:8px 0 14px}
img{max-width:100%;height:auto}table{max-width:100%}blockquote{margin-left:0}
a{color:#1d4ed8}
</style></head><body>
<h1>${esc(h.subject || '(sem assunto)')}</h1>
<table class="hdr">${head}</table>
<hr>
<div class="msg">${bodyHtml}</div>
</body></html>`;

  const pf = document.createElement('iframe');
  // Sem scripts lá dentro; "allow-modals" é preciso para a janela de impressão.
  pf.setAttribute('sandbox', 'allow-same-origin allow-modals');
  pf.setAttribute('aria-hidden', 'true');
  pf.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  pf.srcdoc = html;
  pf.onload = () => {
    const doc = pf.contentDocument;
    const win = pf.contentWindow;
    if (!doc || !win) return;
    const imgs = Array.from(doc.images).filter((i) => !i.complete);
    const go = () => {
      win.focus();
      win.print();
      setTimeout(() => pf.remove(), 1000);
    };
    if (!imgs.length) return go();
    let left = imgs.length;
    const done = () => {
      left -= 1;
      if (left === 0) go();
    };
    imgs.forEach((i) => {
      i.addEventListener('load', done);
      i.addEventListener('error', done);
    });
    // Não fica à espera para sempre de uma imagem lenta.
    setTimeout(() => left > 0 && ((left = 0), go()), 4000);
  };
  document.body.appendChild(pf);
}
