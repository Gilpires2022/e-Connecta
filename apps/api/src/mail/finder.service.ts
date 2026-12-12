import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ArchiveService, type ArchiveEntry } from './archive.service';
import { norm, terms } from './search';
import { FOLDERS, type Address, type Folder } from './types';

/**
 * "Procurar mensagem": uma só pesquisa nas pastas do e-Connecta e no arquivo de ficheiros .eml.
 * Cada filtro preenchido tem de bater certo (texto, pessoa, conta, pasta, datas, anexos).
 */

export interface FindOptions {
  q?: string;
  /** 'subject' = só no assunto; 'all' = assunto, pessoas, texto e nomes dos anexos. */
  scope?: 'all' | 'subject';
  person?: string;
  accountId?: string;
  /** '' = tudo; 'connecta' = todas as pastas do e-Connecta; uma pasta; 'arquivo' / 'arquivo-recebidos' / 'arquivo-enviados'. */
  where?: string;
  from?: string;
  to?: string;
  attachments?: boolean;
}

export interface FoundItem {
  source: 'connecta' | 'archive';
  id: string;
  accountAddress: string | null;
  accountId: string | null;
  fromName: string | null;
  fromAddress: string | null;
  toFirst: string | null;
  subject: string;
  snippet: string;
  receivedAt: string;
  hasAttachments: boolean;
  isRead: boolean;
  folder: Folder | null;
  archiveKind: 'recebidos' | 'enviados' | null;
  person: string | null;
}

const LIMIT = 300;

/** Data "AAAA-MM-DD" no fuso do computador; fim do dia quando é a data final. */
function day(s: string | undefined, end: boolean): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? '');
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (end) d.setHours(23, 59, 59, 999);
  return d;
}

/** Pessoa: se tiver um e-mail, procura por esse e-mail; senão, por cada palavra do nome. */
function personTerms(p: string | undefined): { email?: string; words: string[] } {
  if (!p?.trim()) return { words: [] };
  const email = /[^\s<>()"']+@[^\s<>()"']+\.[a-z]{2,}/i.exec(p)?.[0];
  if (email) return { email: email.toLowerCase(), words: [] };
  return { words: terms(p.replace(/[()<>"',;]/g, ' ')) };
}

function peopleText(
  fromName: string | null,
  fromAddress: string | null,
  to: Address[],
  cc: Address[],
) {
  return norm(
    [fromName, fromAddress, ...[...to, ...cc].flatMap((a) => [a.name, a.address])]
      .filter(Boolean)
      .join(' '),
  );
}

/** Palavras "começadas por": "form" encontra "formação", mas "formacoes" já não encontra "informações". */
const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const START = '(^|[^a-z0-9])';
const cache = new Map<string, RegExp>();
function re(w: string) {
  let r = cache.get(w);
  if (!r) {
    r = new RegExp(START + esc(w));
    if (cache.size > 500) cache.clear();
    cache.set(w, r);
  }
  return r;
}
const has = (text: string, w: string) => text.includes(w) && re(w).test(text);

function personMatches(pt: { email?: string; words: string[] }, people: string) {
  if (pt.email) return people.includes(pt.email);
  return pt.words.every((w) => has(people, w));
}

@Injectable()
export class FinderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly archive: ArchiveService,
  ) {}

  async find(userId: string, o: FindOptions) {
    const words = o.q ? terms(o.q) : [];
    const pt = personTerms(o.person);
    const from = day(o.from, false);
    const to = day(o.to, true);
    const where = o.where ?? '';
    const wantDb = !where.startsWith('arquivo');
    const wantArchive = where === '' || where.startsWith('arquivo');

    const accounts = await this.prisma.emailAccount.findMany({
      where: { userId },
      select: { id: true, address: true },
    });
    const account = o.accountId ? accounts.find((a) => a.id === o.accountId) : undefined;

    const results: FoundItem[] = [];
    const seenIds = new Set<string>();
    // A mesma mensagem pode estar no servidor e no arquivo: assunto + minuto do envio identificam-na.
    const seenKeys = new Set<string>();
    const keyOf = (subject: string, date: Date, minuteShift = 0) =>
      `${norm(subject)}|${Math.floor(date.getTime() / 60_000) + minuteShift}`;

    // ---------- Pastas do e-Connecta ----------
    if (wantDb) {
      const folder = (FOLDERS as string[]).includes(where) ? where : undefined;
      const headWords = [...pt.words, ...(pt.email ? [pt.email] : [])];
      // Palavras: a base de dados procura o início de palavra (expressão regular do PostgreSQL).
      let ids: string[] | undefined;
      if (words.length || headWords.length) {
        const conds = [
          ...words.map((w) =>
            o.scope === 'subject'
              ? Prisma.sql`m."searchHead" ~ ${START + esc(w)}`
              : Prisma.sql`(m."searchHead" ~ ${START + esc(w)} OR m."searchBody" ~ ${START + esc(w)})`,
          ),
          ...headWords.map((w) => Prisma.sql`m."searchHead" ~ ${START + esc(w)}`),
        ];
        const rows = await this.prisma.$queryRaw<{ id: string }[]>(
          Prisma.sql`SELECT m.id::text AS id FROM "EmailMessage" m JOIN "EmailAccount" a ON a.id = m."accountId"
            WHERE a."userId"::text = ${userId} AND ${Prisma.join(conds, ' AND ')}
            ORDER BY m."receivedAt" DESC LIMIT 3000`,
        );
        ids = rows.map((r) => r.id);
      }
      const dbWhere: Prisma.EmailMessageWhereInput = {
        account: { userId },
        ...(ids ? { id: { in: ids } } : {}),
        ...(folder ? { folder } : {}),
        ...(o.accountId ? { accountId: o.accountId } : {}),
        ...(o.attachments ? { hasAttachments: true } : {}),
        ...(from || to
          ? { receivedAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }
          : {}),
      };
      const rows = await this.prisma.emailMessage.findMany({
        where: dbWhere,
        orderBy: { receivedAt: 'desc' },
        take: ids ? 3000 : LIMIT,
        select: {
          id: true,
          accountId: true,
          folder: true,
          fromName: true,
          fromAddress: true,
          toList: true,
          ccList: true,
          subject: true,
          snippet: true,
          receivedAt: true,
          hasAttachments: true,
          isRead: true,
          messageIdHeader: true,
          account: { select: { address: true } },
        },
      });
      for (const m of rows) {
        const toL = (m.toList as unknown as Address[]) ?? [];
        const ccL = (m.ccList as unknown as Address[]) ?? [];
        if (o.scope === 'subject') {
          const subj = norm(m.subject);
          if (!words.every((w) => has(subj, w))) continue;
        }
        if (
          (pt.email || pt.words.length) &&
          !personMatches(pt, peopleText(m.fromName, m.fromAddress, toL, ccL))
        )
          continue;
        if (m.messageIdHeader) seenIds.add(m.messageIdHeader.toLowerCase());
        seenKeys.add(keyOf(m.subject, m.receivedAt));
        const t = toL[0];
        results.push({
          source: 'connecta',
          id: m.id,
          accountId: m.accountId,
          accountAddress: m.account.address,
          fromName: m.fromName,
          fromAddress: m.fromAddress,
          toFirst: t ? t.name || t.address : null,
          subject: m.subject,
          snippet: m.snippet,
          receivedAt: m.receivedAt.toISOString(),
          hasAttachments: m.hasAttachments,
          isRead: m.isRead,
          folder: m.folder as Folder,
          archiveKind: null,
          person: null,
        });
      }
    }

    // ---------- Arquivo (.eml) ----------
    if (wantArchive && (await this.archive.allowed(userId))) {
      const entries = await this.archive.all();
      const addrs = accounts.map((a) => a.address.toLowerCase());
      // A que conta pertence cada mensagem do arquivo: a conta que aparece no remetente ou nos destinatários.
      const owner = (e: ArchiveEntry): string | null => {
        const inMsg =
          e.kind === 'enviados' ? [e.fromAddress] : [...e.to, ...e.cc].map((a) => a.address);
        return addrs.find((a) => inMsg.includes(a)) ?? null;
      };
      const counts = new Map<string, number>();
      for (const e of entries) {
        const ow = owner(e);
        if (ow) counts.set(ow, (counts.get(ow) ?? 0) + 1);
      }
      // Sem conta visível (ex.: Bcc ou listas): fica na conta com mais mensagens no arquivo.
      const usual = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      const archiveSeen = new Map<string, number>();
      for (const e of entries) {
        if (where === 'arquivo-recebidos' && e.kind !== 'recebidos') continue;
        if (where === 'arquivo-enviados' && e.kind !== 'enviados') continue;
        if (o.attachments && !e.hasAttachments) continue;
        const d = new Date(e.date);
        if (from && d < from) continue;
        if (to && d > to) continue;
        const ow = owner(e) ?? usual;
        if (account && ow !== account.address.toLowerCase()) continue;
        if (o.scope === 'subject') {
          if (!words.every((w) => has(e.subj, w))) continue;
        } else if (!words.every((w) => has(e.head, w) || has(e.body, w) || has(e.files, w)))
          continue;
        if (pt.email || pt.words.length) {
          const people = `${peopleText(e.fromName, e.fromAddress, e.to, e.cc)} ${norm(e.person)}`;
          if (!personMatches(pt, people)) continue;
        }
        // A mesma mensagem ainda no servidor: mostra só a do e-Connecta.
        if (e.messageId && seenIds.has(e.messageId.toLowerCase())) continue;
        // Cópias da mesma mensagem nas pastas de várias pessoas: mostra só uma.
        // Com o filtro de pessoa, prefere a cópia que está na pasta dessa pessoa.
        const copyKey = e.messageId?.toLowerCase() ?? `${e.size}|${e.date}|${e.subj}`;
        const prev = archiveSeen.get(copyKey);
        if (prev !== undefined) {
          const want = (pt.email || pt.words.length) && personMatches(pt, norm(e.person));
          const old = results[prev]!;
          if (want && !personMatches(pt, norm(old.person ?? '')))
            results[prev] = { ...old, id: e.id, person: e.person };
          continue;
        }
        archiveSeen.set(copyKey, results.length);
        if ([-1, 0, 1].some((k) => seenKeys.has(keyOf(e.subject, d, k)))) continue;
        const t = e.to[0];
        results.push({
          source: 'archive',
          id: e.id,
          accountId: accounts.find((a) => a.address.toLowerCase() === ow)?.id ?? null,
          accountAddress: ow,
          fromName: e.fromName,
          fromAddress: e.fromAddress,
          toFirst: t ? t.name || t.address : null,
          subject: e.subject,
          snippet: e.snippet,
          receivedAt: e.date,
          hasAttachments: e.hasAttachments,
          isRead: true,
          folder: null,
          archiveKind: e.kind,
          person: e.person,
        });
      }
    }

    results.sort((a, b) =>
      a.receivedAt < b.receivedAt ? 1 : a.receivedAt > b.receivedAt ? -1 : 0,
    );
    return {
      total: results.length,
      results: results.slice(0, LIMIT),
      archive: { ...this.archive.status(), folder: this.archive.root },
    };
  }

  /** Sugestões de pessoas: pastas do arquivo e remetentes frequentes no e-Connecta. */
  async people(userId: string): Promise<string[]> {
    const rows = await this.prisma.emailMessage.groupBy({
      by: ['fromName', 'fromAddress'],
      where: { account: { userId }, fromAddress: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { fromAddress: 'desc' } },
      take: 300,
    });
    const set = new Set((await this.archive.allowed(userId)) ? this.archive.people() : []);
    const known = new Set(
      [...set].map((p) => /\(([^)]+@[^)]+)\)/.exec(p)?.[1]?.toLowerCase()).filter(Boolean),
    );
    for (const r of rows) {
      if (!r.fromAddress || known.has(r.fromAddress.toLowerCase())) continue;
      set.add(r.fromName ? `${r.fromName} (${r.fromAddress})` : r.fromAddress);
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'pt'));
  }
}
