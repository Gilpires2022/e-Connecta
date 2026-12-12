import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { ImapFlow } from 'imapflow';
import { PrismaService } from '../prisma/prisma.service';
import { open } from '../vault/vault';
import { ArchiveService } from './archive.service';

/**
 * Espaço das caixas IMAP (por exemplo grupolampreia.com, 1 GB).
 *
 * Várias vezes por dia o e-Connecta pergunta ao servidor quanto espaço está ocupado. Quando chega
 * ao limite (70%), guarda logo as mensagens no arquivo do OneDrive ("Enviados para" / "Recebidos de",
 * uma cópia por pessoa) e confere-as. Apagar do servidor só acontece quando o utilizador carrega
 * em "Apagar do servidor" no aviso — e só mensagens que estão guardadas e conferidas no disco.
 */

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const LIMIT = Number(process.env.CONNECTA_QUOTA_LIMIT ?? 70);
const TARGET = Number(process.env.CONNECTA_QUOTA_TARGET ?? 50);
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
const SCRIPT = resolve(__dirname, '../../scripts/exportar-caixa.cjs');
const STATE_FILE = resolve(__dirname, '../../.cache/quota.json');

export interface QuotaState {
  accountId: string;
  userId: string;
  address: string;
  percent: number;
  usage: number;
  limit: number;
  checkedAt: string;
  /** Estado da limpeza quando passou do limite. */
  phase: 'ok' | 'exporting' | 'ready' | 'cleaning' | 'error';
  message: string | null;
  exported: { novos: number; erros: number } | null;
  suggestion: { corte: string; mensagens: number; bytes: number; depois: number } | null;
  snoozeUntil: string | null;
  lastClean: { at: string; apagadas: number; bytes: number; percentDepois: number | null } | null;
}

function runScript(
  args: string[],
): Promise<{ result: Record<string, unknown> | null; log: string }> {
  return new Promise((ok, fail) => {
    execFile(
      process.execPath,
      [SCRIPT, ...args],
      {
        cwd: resolve(dirname(SCRIPT), '..'),
        maxBuffer: 64 * 1024 * 1024,
        timeout: 2 * 60 * 60 * 1000,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        const line = stdout
          .split('\n')
          .reverse()
          .find((l) => l.startsWith('RESULTADO:'));
        if (err && !line)
          return fail(new Error((stderr || err.message).trim().split('\n').pop() || 'falhou'));
        ok({ result: line ? JSON.parse(line.slice('RESULTADO:'.length)) : null, log: stdout });
      },
    );
  });
}

@Injectable()
export class QuotaService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Espaço');
  private timer?: NodeJS.Timeout;
  private states = new Map<string, QuotaState>();
  private loaded = false;
  private busy = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly archive: ArchiveService,
  ) {}

  onModuleInit() {
    setTimeout(() => void this.checkAll(), 60_000);
    this.timer = setInterval(() => void this.checkAll(), CHECK_EVERY_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async load() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const list = JSON.parse(await fs.readFile(STATE_FILE, 'utf8')) as QuotaState[];
      for (const s of list) {
        // Um trabalho interrompido (e-Connecta fechado a meio) volta a ser feito na próxima verificação.
        if (s.phase === 'exporting' || s.phase === 'cleaning') s.phase = 'error';
        this.states.set(s.accountId, s);
      }
    } catch {
      /* ainda não há estado guardado */
    }
  }

  private async save() {
    await fs.mkdir(dirname(STATE_FILE), { recursive: true });
    await fs.writeFile(STATE_FILE, JSON.stringify([...this.states.values()], null, 2));
  }

  private async quota(accountId: string) {
    const a = await this.prisma.emailAccount.findUnique({ where: { id: accountId } });
    if (!a?.imapHost) return null;
    const creds = open<{ username: string; password: string }>(a.credentials);
    const client = new ImapFlow({
      host: a.imapHost,
      port: a.imapPort ?? 993,
      secure: true,
      auth: { user: creds.username, pass: creds.password },
      logger: false,
      tls: { rejectUnauthorized: true },
      connectionTimeout: 30000,
      greetingTimeout: 30000,
    });
    client.on('error', () => undefined);
    try {
      await client.connect();
      if (!client.capabilities.has('QUOTA')) return null;
      const q = await client.getQuota('INBOX');
      if (!q || !q.storage?.limit) return null;
      return { account: a, usage: q.storage.usage ?? 0, limit: q.storage.limit };
    } finally {
      await client.logout().catch(() => undefined);
    }
  }

  /** Verifica todas as contas IMAP. */
  async checkAll() {
    await this.load();
    const accounts = await this.prisma.emailAccount.findMany({
      where: { imapHost: { not: null } },
      select: { id: true },
    });
    for (const a of accounts)
      await this.check(a.id).catch((e) =>
        this.log.warn(`Não consegui ver o espaço: ${(e as Error).message}`),
      );
  }

  async check(accountId: string): Promise<QuotaState | null> {
    await this.load();
    if (this.busy.has(accountId)) return this.states.get(accountId) ?? null;
    const q = await this.quota(accountId);
    if (!q) return null;
    const prev = this.states.get(accountId);
    const percent = Math.round((q.usage / q.limit) * 100);
    const s: QuotaState = {
      accountId,
      userId: q.account.userId,
      address: q.account.address,
      percent,
      usage: q.usage,
      limit: q.limit,
      checkedAt: new Date().toISOString(),
      phase: 'ok',
      message: null,
      exported: null,
      suggestion: null,
      snoozeUntil: prev?.snoozeUntil ?? null,
      lastClean: prev?.lastClean ?? null,
    };
    this.states.set(accountId, s);
    if (percent < LIMIT) {
      s.snoozeUntil = null;
      await this.save();
      return s;
    }
    this.log.log(`${s.address} está a ${percent}%: a guardar as mensagens no arquivo do OneDrive.`);
    await this.prepare(s);
    return s;
  }

  /** Guarda tudo no arquivo e calcula até que data se pode apagar. */
  private async prepare(s: QuotaState) {
    this.busy.add(s.accountId);
    s.phase = 'exporting';
    await this.save();
    try {
      const dest = this.archive.root;
      const exp = await runScript(['exportar', '--conta', s.address, '--destino', dest]);
      s.exported = { novos: Number(exp.result?.novos ?? 0), erros: Number(exp.result?.erros ?? 0) };
      const sug = await runScript([
        'sugerir',
        '--conta',
        s.address,
        '--destino',
        dest,
        '--alvo',
        String(TARGET),
      ]);
      const r = sug.result as {
        corte: string | null;
        mensagens: number;
        bytes: number;
        depois: number;
      } | null;
      s.suggestion =
        r?.corte && r.mensagens > 0
          ? { corte: r.corte, mensagens: r.mensagens, bytes: r.bytes, depois: r.depois }
          : null;
      s.phase = s.suggestion ? 'ready' : 'error';
      s.message = s.suggestion ? null : 'Não encontrei mensagens guardadas que se possam apagar.';
      void this.archive.refresh(true).catch(() => undefined);
    } catch (e) {
      s.phase = 'error';
      s.message = `Não consegui guardar as mensagens: ${(e as Error).message}`;
      this.log.warn(s.message);
    } finally {
      this.busy.delete(s.accountId);
      await this.save();
    }
  }

  /** Avisos para o utilizador (só as contas acima do limite e não adiadas). */
  async alerts(userId: string) {
    await this.load();
    const now = Date.now();
    return [...this.states.values()]
      .filter(
        (s) =>
          s.userId === userId &&
          s.percent >= LIMIT &&
          !(s.snoozeUntil && Date.parse(s.snoozeUntil) > now),
      )
      .map(({ userId: _u, ...s }) => ({ ...s, limitPercent: LIMIT, target: TARGET }));
  }

  private own(userId: string, accountId: string) {
    const s = this.states.get(accountId);
    if (!s || s.userId !== userId) throw new NotFoundException('Conta não encontrada.');
    return s;
  }

  async later(userId: string, accountId: string) {
    await this.load();
    const s = this.own(userId, accountId);
    s.snoozeUntil = new Date(Date.now() + SNOOZE_MS).toISOString();
    await this.save();
    return { ok: true };
  }

  /** "Apagar do servidor": só depois do clique do utilizador, com a data que lhe foi mostrada. */
  async clean(userId: string, accountId: string, corte: string) {
    await this.load();
    const s = this.own(userId, accountId);
    if (s.phase !== 'ready' || !s.suggestion || s.suggestion.corte !== corte) {
      throw new BadRequestException(
        'O aviso mudou entretanto. Atualize a página e confirme de novo.',
      );
    }
    if (this.busy.has(accountId)) throw new BadRequestException('Já está a tratar desta caixa.');
    this.busy.add(accountId);
    s.phase = 'cleaning';
    await this.save();
    try {
      const dest = this.archive.root;
      // Volta a guardar o que tenha chegado entretanto e só depois apaga (o script recusa o que não estiver conferido).
      await runScript(['exportar', '--conta', s.address, '--destino', dest]);
      const r = await runScript([
        'apagar',
        '--conta',
        s.address,
        '--destino',
        dest,
        '--antes-de',
        corte,
        '--confirmo',
        'sim',
      ]);
      const q = r.result?.quota as { usage?: number; limit?: number } | null;
      s.lastClean = {
        at: new Date().toISOString(),
        apagadas: Number(r.result?.apagadas ?? 0),
        bytes: Number(r.result?.bytes ?? 0),
        percentDepois: q?.limit ? Math.round(((q.usage ?? 0) / q.limit) * 100) : null,
      };
      this.log.log(
        `${s.address}: ${s.lastClean.apagadas} mensagens apagadas do servidor (guardadas no arquivo).`,
      );
      if (s.lastClean.percentDepois !== null) s.percent = s.lastClean.percentDepois;
      s.phase = 'ok';
      s.suggestion = null;
      s.message = null;
    } catch (e) {
      s.phase = 'error';
      s.message = `Não consegui apagar: ${(e as Error).message}`;
    } finally {
      this.busy.delete(accountId);
      await this.save();
    }
    // O servidor pode demorar a atualizar o espaço ocupado: volta a ver daqui a pouco.
    setTimeout(() => void this.check(accountId).catch(() => undefined), 2 * 60_000);
    return { ...s, userId: undefined };
  }
}
