import { createHash } from 'node:crypto';
import sanitizeHtml from 'sanitize-html';
import type { InlineImage } from './types';

/**
 * Limpeza do HTML dos e-mails (secções 11 e 12 do documento geral):
 * - sem scripts, formulários, iframes nem eventos;
 * - imagens remotas trocadas por cópias descarregadas pelo servidor (/api/mail/image/<hash>);
 * - pixels de rastreio (1x1, ocultos ou de serviços de rastreio conhecidos) removidos;
 * - imagens incorporadas (cid:) trocadas por data URIs.
 * O site mostra o resultado num iframe sandbox, sem scripts e com CSP restrita.
 */

const TRACKER_HOSTS = [
  'mailtrack.io',
  'mailtrack.com',
  'list-manage.com/track',
  'open.convertkit',
  'track.hubspot',
  'hubspot.com/e1t',
  't.sidekickopen',
  'pixel.',
  'trk.',
  'tracking.',
  'mandrillapp.com/track',
  'sendgrid.net/wf/open',
  'mailchimp.com/track',
  'email.mg.',
  'bit.ly/open',
  'beacon.',
  'open.aspx',
  '/open.gif',
  '/track/open',
  '/o.gif',
  'e.customeriomail',
  'mktomail.com/trk',
  'returnpath.net/pixel',
  'doubleclick.net',
  'google-analytics.com',
];

export function urlHash(url: string): string {
  return createHash('sha256').update(url).digest('hex').slice(0, 40);
}

function isTracker(src: string, attribs: Record<string, string>): boolean {
  const lower = src.toLowerCase();
  if (TRACKER_HOSTS.some((t) => lower.includes(t))) return true;
  const w = Number.parseInt(attribs.width ?? '', 10);
  const h = Number.parseInt(attribs.height ?? '', 10);
  if ((w > 0 && w <= 2) || (h > 0 && h <= 2)) return true;
  const style = (attribs.style ?? '').replace(/\s/g, '').toLowerCase();
  if (/display:none|visibility:hidden|(^|;)width:[01]px|(^|;)height:[01]px|opacity:0(;|$)/.test(style)) return true;
  return false;
}

export interface CleanResult {
  html: string;
  /** Imagens remotas a descarregar pelo servidor. */
  remote: { hash: string; url: string }[];
}

export function cleanHtml(raw: string, inline: InlineImage[]): CleanResult {
  const remote = new Map<string, string>();
  const cids = new Map(inline.map((i) => [i.cid.toLowerCase(), i.dataUri]));

  const html = sanitizeHtml(raw, {
    allowedTags: [
      ...sanitizeHtml.defaults.allowedTags,
      'img',
      'style',
      'font',
      'center',
      'span',
      'div',
      'table',
      'thead',
      'tbody',
      'tfoot',
      'tr',
      'td',
      'th',
      'caption',
      'colgroup',
      'col',
      'u',
      's',
      'strike',
      'sup',
      'sub',
      'hr',
      'br',
    ],
    allowVulnerableTags: true, // <style>: seguro porque o iframe não corre scripts e a CSP bloqueia pedidos externos.
    allowedAttributes: {
      '*': ['style', 'align', 'valign', 'width', 'height', 'bgcolor', 'color', 'class', 'dir', 'border',
        'cellpadding', 'cellspacing', 'colspan', 'rowspan', 'face', 'size', 'title', 'lang'],
      a: ['href', 'name', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height', 'style'],
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel', 'data', 'cid'],
    allowedSchemesByTag: { img: ['http', 'https', 'data', 'cid'] },
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: { ...attribs, target: '_blank', rel: 'noopener noreferrer nofollow' },
      }),
      img: (tagName, attribs) => {
        const src = (attribs.src ?? '').trim();
        if (/^cid:/i.test(src)) {
          const data = cids.get(src.slice(4).replace(/[<>]/g, '').toLowerCase());
          return data ? { tagName, attribs: { ...attribs, src: data } } : { tagName: 'span', attribs: {} };
        }
        if (/^https?:\/\//i.test(src)) {
          if (isTracker(src, attribs)) return { tagName: 'span', attribs: {} };
          const hash = urlHash(src);
          remote.set(hash, src);
          return { tagName, attribs: { ...attribs, src: `__CONNECTA_IMG__/${hash}` } };
        }
        if (/^data:image\/(png|jpe?g|gif|webp);/i.test(src)) return { tagName, attribs };
        return { tagName: 'span', attribs: {} };
      },
    },
    exclusiveFilter: (frame) => frame.tag === 'span' && !frame.text.trim() && Object.keys(frame.attribs).length === 0 && frame.mediaChildren.length === 0,
  });

  return { html, remote: [...remote].map(([hash, url]) => ({ hash, url })) };
}

/** Texto simples → HTML seguro (para mensagens sem HTML). */
export function textToHtml(text: string): string {
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const linked = esc.replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" target="_blank" rel="noopener noreferrer nofollow">$1</a>',
  );
  return `<div style="white-space:pre-wrap;font-family:inherit">${linked}</div>`;
}

/** HTML → texto curto para pré-visualização. */
export function snippetOf(html: string | undefined, text: string | undefined): string {
  const src = text ?? sanitizeHtml(html ?? '', { allowedTags: [], allowedAttributes: {} });
  return src.replace(/\s+/g, ' ').trim().slice(0, 200);
}

/**
 * Corpo escrito no editor do Connecta (pode ter imagens coladas).
 * Só fica formatação simples; as imagens coladas vêm como <img data-upload-id="…"> e são
 * trocadas por cid: (imagem incorporada na própria mensagem). Qualquer outra imagem é removida.
 */
export function cleanComposeHtml(raw: string): { html: string; uploadIds: string[] } {
  const ids = new Set<string>();
  const html = sanitizeHtml(raw, {
    allowedTags: ['div', 'p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'span', 'ul', 'ol', 'li', 'a', 'img', 'blockquote'],
    allowedAttributes: { a: ['href'], img: ['src', 'width', 'style', 'alt'] },
    allowedSchemes: ['http', 'https', 'mailto', 'cid'],
    allowedSchemesByTag: { img: ['cid'] },
    transformTags: {
      img: (tagName, attribs): sanitizeHtml.Tag => {
        const id = attribs['data-upload-id'] ?? '';
        if (!/^[0-9a-f-]{36}$/i.test(id)) return { tagName: 'span', attribs: {} as sanitizeHtml.Attributes };
        ids.add(id);
        return {
          tagName,
          attribs: { src: `cid:up-${id}@connecta`, alt: '', style: 'max-width:100%;height:auto' },
        };
      },
      a: (tagName, attribs) => ({ tagName, attribs: { href: attribs.href ?? '' } }),
    },
  });
  return { html, uploadIds: [...ids] };
}

/** HTML do editor → texto simples (para a versão sem formatação do e-mail). */
export function composeHtmlToText(html: string): string {
  return sanitizeHtml(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(div|p|li|blockquote)>/gi, '\n')
      .replace(/<img[^>]*>/gi, '[imagem]'),
    { allowedTags: [], allowedAttributes: {} },
  )
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
