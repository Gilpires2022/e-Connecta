import type { Address } from './types';

/** Texto para pesquisa: minúsculas, sem acentos, espaços simples ("João" encontra "joao" e vice-versa). */
export function norm(s: string | null | undefined): string {
  return (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Cabeçalhos pesquisáveis: assunto, remetente, destinatários e pré-visualização. */
export function searchHead(m: {
  subject?: string | null;
  fromName?: string | null;
  fromAddress?: string | null;
  to?: Address[];
  cc?: Address[];
  snippet?: string | null;
}): string {
  const people = [...(m.to ?? []), ...(m.cc ?? [])]
    .map((a) => `${a.name ?? ''} ${a.address}`)
    .join(' ');
  return norm(
    `${m.subject ?? ''} ${m.fromName ?? ''} ${m.fromAddress ?? ''} ${people} ${m.snippet ?? ''}`,
  ).slice(0, 4000);
}

/** Corpo pesquisável (sem HTML), limitado para não pesar na base de dados. */
export function searchBody(
  html: string | null | undefined,
  text: string | null | undefined,
): string {
  const plain =
    text ??
    (html ?? '')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');
  return norm(plain).slice(0, 20000);
}

/** Palavras da pesquisa (cada uma tem de aparecer). */
export function terms(q: string): string[] {
  return norm(q)
    .split(' ')
    .filter((t) => t.length >= 2)
    .slice(0, 8);
}
