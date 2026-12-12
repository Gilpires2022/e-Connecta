import { Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser';
import { PrismaService } from '../prisma/prisma.service';
import { cleanHtml, snippetOf, textToHtml } from './html';
import { norm, searchBody, searchHead } from './search';
import type { Address, AttachmentInfo } from './types';
import { mapLimit } from './types';
import { buildZip } from './zip';

/**
 * Arquivo de e-mails guardados como ficheiros .eml (por exemplo no OneDrive).
 * Estrutura: <raiz>\Recebidos de\<pessoa>\*.eml e <raiz>\Enviados para\<pessoa>\*.eml.
 * Uma mensagem com várias pessoas tem uma cópia na pasta de cada uma (a pesquisa mostra-a uma só vez).
 *
 * Os ficheiros só são lidos, nunca alterados. Para a pesquisa ser rápida, o e-Connecta guarda
 * um índice (assunto, pessoas, data, texto) em apps/api/.cache — fora do OneDrive.
 */

export const ARCHIVE_FOLDERS = { recebidos: 'Recebidos de', enviados: 'Enviados para' } as const;
export type ArchiveKind = keyof typeof ARCHIVE_FOLDERS;

export interface ArchiveEntry {
  id: string;
  rel: string;
  size: number;
  mtime: number;
  kind: ArchiveKind;
  /** Nome da pasta da pessoa (ex.: "João Silva (joao@empresa.pt)"). */
  person: string;
  subject: string;
  fromName: string | null;
  fromAddress: string | null;
  to: Address[];
  cc: Address[];
  date: string;
  messageId: string | null;
  hasAttachments: boolean;
  snippet: string;
  head: string;
  body: string;
  /** Assunto sem acentos, para "procurar só no assunto". */
  subj: string;
  /** Nomes dos anexos, também pesquisáveis. */
  files: string;
}

const INDEX_VERSION = 1;
const CACHE_FILE = resolve(__dirname, '../../.cache/arquivo-indice.json');
const MAX_INLINE_BYTES = 2 * 1024 * 1024;

function defaultRoot() {
  const home = process.env.USERPROFILE ?? process.env.HOME ?? '';
  return join(home, 'OneDrive', 'GRUPO LAMPREIA', 'MENSAGENS E-MAIL');
}

function addresses(a: AddressObject | AddressObject[] | undefined): Address[] {
  const list = Array.isArray(a) ? a : a ? [a] : [];
  return list
    .flatMap((x) => x.value)
    .filter((v) => v.address)
    .map((v) => ({ ...(v.name ? { name: v.name } : {}), address: v.address!.toLowerCase() }));
}

function isInlineImage(a: ParsedMail['attachments'][number]) {
  return (
    Boolean(a.contentId) &&
    a.contentType.startsWith('image/') &&
    a.contentDisposition !== 'attachment'
  );
}

@Injectable()
export class ArchiveService implements OnModuleInit {
  private readonly log = new Logger('Arquivo');
  readonly root = resolve(process.env.CONNECTA_ARCHIVE_DIR?.trim() || defaultRoot());
  private entries = new Map<string, ArchiveEntry>();
  private loaded = false;
  private scanning: Promise<void> | null = null;
  private lastScan = 0;
  progress = { done: 0, total: 0 };

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    // Prepara o índice em segundo plano, para a primeira pesquisa já ser rápida.
    setTimeout(
      () =>
        void this.refresh().catch((e) =>
          this.log.warn(`Índice do arquivo: ${(e as Error).message}`),
        ),
      5000,
    );
  }

  /** Estado do arquivo (para o ecrã mostrar "a preparar… 300 de 762"). */
  status() {
    return {
      available: this.entries.size > 0 || this.scanning !== null,
      ready: this.loaded && this.scanning === null,
      count: this.entries.size,
      ...this.progress,
    };
  }

  /** Pastas de pessoas no arquivo (para sugerir nomes na pesquisa). */
  people(): string[] {
    const set = new Set<string>();
    for (const e of this.entries.values()) if (e.person) set.add(e.person);
    return [...set].sort((a, b) => a.localeCompare(b, 'pt'));
  }

  private async loadCache() {
    if (this.loaded) return;
    try {
      const raw = JSON.parse(await fs.readFile(CACHE_FILE, 'utf8')) as {
        v: number;
        root: string;
        entries: ArchiveEntry[];
      };
      if (raw.v === INDEX_VERSION && raw.root === this.root)
        for (const e of raw.entries) this.entries.set(e.id, e);
    } catch {
      /* ainda não há índice */
    }
    this.loaded = true;
  }

  private async saveCache() {
    await fs.mkdir(resolve(CACHE_FILE, '..'), { recursive: true });
    const tmp = `${CACHE_FILE}.tmp`;
    await fs.writeFile(
      tmp,
      JSON.stringify({ v: INDEX_VERSION, root: this.root, entries: [...this.entries.values()] }),
    );
    await fs.rename(tmp, CACHE_FILE);
  }

  private async walk(dir: string, out: string[]) {
    let list: import('node:fs').Dirent[];
    try {
      list = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const d of list) {
      const p = join(dir, d.name);
      if (d.isDirectory()) await this.walk(p, out);
      else if (d.isFile() && d.name.toLowerCase().endsWith('.eml')) out.push(p);
    }
  }

  /** Atualiza o índice: lê só os ficheiros novos ou alterados; esquece os que desapareceram. */
  refresh(force = false): Promise<void> {
    if (this.scanning) return this.scanning;
    if (!force && this.loaded && Date.now() - this.lastScan < 60_000) return Promise.resolve();
    this.scanning = this.scan().finally(() => {
      this.scanning = null;
      this.lastScan = Date.now();
    });
    return this.scanning;
  }

  private async scan() {
    await this.loadCache();
    const files: { path: string; kind: ArchiveKind }[] = [];
    for (const kind of Object.keys(ARCHIVE_FOLDERS) as ArchiveKind[]) {
      const found: string[] = [];
      await this.walk(join(this.root, ARCHIVE_FOLDERS[kind]), found);
      files.push(...found.map((path) => ({ path, kind })));
    }
    const seen = new Set<string>();
    const todo: {
      path: string;
      kind: ArchiveKind;
      rel: string;
      id: string;
      size: number;
      mtime: number;
    }[] = [];
    await mapLimit(files, 16, async (f) => {
      const rel = relative(this.root, f.path);
      const id = createHash('sha1').update(rel.toLowerCase()).digest('hex').slice(0, 24);
      seen.add(id);
      const st = await fs.stat(f.path).catch(() => null);
      if (!st) return;
      const old = this.entries.get(id);
      if (old && old.size === st.size && old.mtime === Math.floor(st.mtimeMs)) return;
      todo.push({ ...f, rel, id, size: st.size, mtime: Math.floor(st.mtimeMs) });
    });
    let changed = false;
    for (const id of [...this.entries.keys()]) {
      if (!seen.has(id)) {
        this.entries.delete(id);
        changed = true;
      }
    }
    this.progress = { done: 0, total: todo.length };
    if (todo.length) this.log.log(`A indexar ${todo.length} mensagem(ns) do arquivo…`);
    await mapLimit(todo, 4, async (t) => {
      try {
        const parsed = await simpleParser(await fs.readFile(t.path));
        const parts = t.rel.split(sep);
        const to = addresses(parsed.to);
        const cc = addresses(parsed.cc);
        const from = addresses(parsed.from)[0];
        const atts = parsed.attachments.filter((a) => !isInlineImage(a));
        const subject = parsed.subject ?? '';
        const snippet = snippetOf(parsed.html || undefined, parsed.text || undefined);
        this.entries.set(t.id, {
          id: t.id,
          rel: t.rel,
          size: t.size,
          mtime: t.mtime,
          kind: t.kind,
          person: parts.length > 2 ? parts[1]! : '',
          subject,
          fromName: from?.name ?? null,
          fromAddress: from?.address ?? null,
          to,
          cc,
          date: (parsed.date ?? new Date(t.mtime)).toISOString(),
          messageId: parsed.messageId ?? null,
          hasAttachments: atts.length > 0,
          snippet,
          head: searchHead({
            subject,
            fromName: from?.name,
            fromAddress: from?.address,
            to,
            cc,
            snippet,
          }),
          body: searchBody(parsed.html || null, parsed.text || null),
          subj: norm(subject),
          files: norm(atts.map((a) => a.filename ?? '').join(' ')),
        });
        changed = true;
      } catch (e) {
        this.log.warn(`Não foi possível ler ${t.rel}: ${(e as Error).message}`);
      }
      this.progress.done++;
    });
    if (changed) await this.saveCache();
    if (todo.length) this.log.log(`Arquivo pronto: ${this.entries.size} mensagem(ns).`);
  }

  /** Todas as entradas (a pesquisa e os filtros são feitos por quem chama). */
  async all(): Promise<ArchiveEntry[]> {
    await this.loadCache();
    void this.refresh().catch(() => undefined);
    return [...this.entries.values()];
  }

  /**
   * O arquivo é de quem tem ligada no e-Connecta a conta que enviou as mensagens arquivadas.
   * (Outro utilizador do mesmo e-Connecta não o vê.)
   */
  async allowed(userId: string): Promise<boolean> {
    await this.loadCache();
    const mine = await this.prisma.emailAccount.findMany({
      where: { userId },
      select: { address: true },
    });
    if (!mine.length) return false;
    const addrs = new Set(mine.map((a) => a.address.toLowerCase()));
    for (const e of this.entries.values()) {
      if (e.kind === 'enviados' && e.fromAddress && addrs.has(e.fromAddress)) return true;
      if (e.kind === 'recebidos' && [...e.to, ...e.cc].some((a) => addrs.has(a.address)))
        return true;
    }
    return false;
  }

  async check(userId: string) {
    if (!(await this.allowed(userId)))
      throw new NotFoundException('Mensagem do arquivo não encontrada.');
  }

  private entry(id: string): ArchiveEntry {
    const e = /^[0-9a-f]{24}$/.test(id) ? this.entries.get(id) : undefined;
    if (!e) throw new NotFoundException('Mensagem do arquivo não encontrada.');
    return e;
  }

  /** Caminho completo, garantindo que fica sempre dentro da pasta do arquivo. */
  private path(e: ArchiveEntry) {
    const p = resolve(this.root, e.rel);
    if (!p.startsWith(this.root + sep)) throw new NotFoundException();
    return p;
  }

  private async parse(e: ArchiveEntry) {
    try {
      return await simpleParser(await fs.readFile(this.path(e)));
    } catch {
      throw new NotFoundException(
        'O ficheiro desta mensagem já não está no arquivo (foi movido ou apagado?).',
      );
    }
  }

  async get(id: string) {
    await this.loadCache();
    const e = this.entry(id);
    const parsed = await this.parse(e);
    const inline = parsed.attachments
      .filter((a) => isInlineImage(a) && a.size <= MAX_INLINE_BYTES)
      .map((a) => ({
        cid: a.contentId!.replace(/[<>]/g, ''),
        dataUri: `data:${a.contentType};base64,${a.content.toString('base64')}`,
      }));
    let html: string;
    let remote: { hash: string; url: string }[] = [];
    if (parsed.html) ({ html, remote } = cleanHtml(parsed.html, inline));
    else html = textToHtml(parsed.text ?? '');
    // Imagens de fora: só as que o e-Connecta já tinha guardado (nada é pedido ao remetente).
    const have = new Set(
      remote.length
        ? (
            await this.prisma.remoteImage.findMany({
              where: { urlHash: { in: remote.map((r) => r.hash) } },
              select: { urlHash: true },
            })
          ).map((r) => r.urlHash)
        : [],
    );
    html = html.replace(
      /<img[^>]*src="__CONNECTA_IMG__\/([0-9a-f]+)"[^>]*>/g,
      (tag, hash: string) => (have.has(hash) ? tag : ''),
    );
    const attachments: AttachmentInfo[] = parsed.attachments
      .map((a, idx) => ({ a, idx }))
      .filter(({ a }) => !isInlineImage(a))
      .map(({ a, idx }) => ({
        id: String(idx),
        filename: a.filename || 'anexo',
        contentType: a.contentType,
        size: a.size,
      }));
    return {
      id: e.id,
      source: 'archive' as const,
      kind: e.kind,
      person: e.person,
      file: e.rel,
      fromName: e.fromName,
      fromAddress: e.fromAddress,
      to: e.to,
      cc: e.cc,
      subject: e.subject,
      receivedAt: e.date,
      hasAttachments: attachments.length > 0,
      attachments,
      html,
    };
  }

  async attachment(id: string, attId: string) {
    await this.loadCache();
    const parsed = await this.parse(this.entry(id));
    const a = parsed.attachments[Number(attId)];
    if (!a || !/^\d+$/.test(attId)) throw new NotFoundException('Anexo não encontrado.');
    return { filename: a.filename || 'anexo', contentType: a.contentType, data: a.content };
  }

  async attachmentsZip(id: string) {
    await this.loadCache();
    const e = this.entry(id);
    const parsed = await this.parse(e);
    const files = parsed.attachments
      .filter((a) => !isInlineImage(a))
      .map((a) => ({ name: a.filename || 'anexo', data: a.content }));
    if (!files.length) throw new NotFoundException('Esta mensagem não tem anexos.');
    const base =
      (e.subject || 'anexos')
        .replace(/[\\/:*?"<>|\r\n]/g, '_')
        .trim()
        .slice(0, 80) || 'anexos';
    return { name: `Anexos - ${base}.zip`, data: buildZip(files) };
  }

  /** O próprio ficheiro .eml (para abrir no Outlook ou Thunderbird). */
  async raw(id: string) {
    await this.loadCache();
    const e = this.entry(id);
    const data = await fs.readFile(this.path(e)).catch(() => {
      throw new NotFoundException('O ficheiro desta mensagem já não está no arquivo.');
    });
    return { name: e.rel.split(sep).pop() ?? 'mensagem.eml', data };
  }

  /** Abre o Explorador do Windows com o ficheiro selecionado. */
  async reveal(id: string) {
    await this.loadCache();
    const p = this.path(this.entry(id));
    await fs.access(p).catch(() => {
      throw new NotFoundException('O ficheiro desta mensagem já não está no arquivo.');
    });
    if (process.platform !== 'win32') return;
    execFile('explorer.exe', [`/select,${p}`], () => undefined);
  }
}
