import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { CalendarItem, EmailAccount } from '@prisma/client';
import { AccountsService } from '../accounts/accounts.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  CalendarPermissionError,
  EventInput,
  ExternalEvent,
  googleCreate,
  googleDelete,
  googleList,
  googleUpdate,
  graphCreate,
  graphDelete,
  graphList,
  graphUpdate,
} from './external';

export interface ExternalItem extends ExternalEvent {
  id: string;
  accountId: string;
  accountAddress: string;
  provider: 'google' | 'microsoft';
}

export interface CalendarWarning {
  accountId: string;
  address: string;
  provider: string;
  message: string;
  /** A conta foi ligada antes de o Connecta pedir acesso ao calendário: é preciso "ligar de novo". */
  needsReconnect: boolean;
}

/** Calendário do Connecta: compromissos e tarefas (documento geral, secção 8). */
@Injectable()
export class CalendarService {
  private readonly log = new Logger('Calendar');
  /** Cache curta para não pedir os calendários das contas a cada clique. */
  private cache = new Map<string, { at: number; events: ExternalEvent[] }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
  ) {}

  private async oauthAccounts(userId: string) {
    return this.prisma.emailAccount.findMany({
      where: { userId, provider: { in: ['google', 'microsoft'] } },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** Compromissos dos calendários das contas (Outlook/Google) no intervalo. */
  private async external(userId: string, from: Date, to: Date) {
    const events: ExternalItem[] = [];
    const warnings: CalendarWarning[] = [];
    for (const acc of await this.oauthAccounts(userId)) {
      const key = `${acc.id}|${from.toISOString()}|${to.toISOString()}`;
      try {
        let list = this.cache.get(key);
        if (!list || Date.now() - list.at > 60_000) {
          const token = await this.accounts.accessToken(acc);
          const evs =
            acc.provider === 'google'
              ? await googleList(token, from, to)
              : await graphList(token, from, to);
          list = { at: Date.now(), events: evs };
          this.cache.set(key, list);
        }
        for (const e of list.events) {
          events.push({
            ...e,
            id: `ext:${acc.id}:${e.externalId}`,
            accountId: acc.id,
            accountAddress: acc.address,
            provider: acc.provider as 'google' | 'microsoft',
          });
        }
      } catch (err) {
        const perm = err instanceof CalendarPermissionError;
        const expired = /expired|revoked|invalid_grant/i.test((err as Error).message);
        warnings.push({
          accountId: acc.id,
          address: acc.address,
          provider: acc.provider,
          needsReconnect: perm || expired,
          message: perm
            ? 'O Connecta ainda não tem autorização para o calendário desta conta.'
            : expired
              ? 'A autorização desta conta expirou.'
              : (err as Error).message,
        });
      }
    }
    return { events, warnings };
  }

  private invalidate(accountId: string) {
    for (const k of this.cache.keys()) if (k.startsWith(`${accountId}|`)) this.cache.delete(k);
  }

  private toInput(it: CalendarItem): EventInput {
    return {
      title: it.title,
      start: it.start,
      end: it.end,
      allDay: it.allDay,
      location: it.location,
      notes: it.notes,
      reminderMinutes: it.reminderMinutes,
    };
  }

  /** Cria/atualiza a cópia no calendário da conta. Devolve uma mensagem de erro, se falhar. */
  private async pushExternal(it: CalendarItem, account: EmailAccount): Promise<string | null> {
    try {
      const token = await this.accounts.accessToken(account);
      const input = this.toInput(it);
      if (it.externalId && it.externalAccountId === account.id) {
        if (account.provider === 'google') await googleUpdate(token, it.externalId, input);
        else await graphUpdate(token, it.externalId, input);
      } else {
        const id =
          account.provider === 'google'
            ? await googleCreate(token, input)
            : await graphCreate(token, input);
        await this.prisma.calendarItem.update({
          where: { id: it.id },
          data: { externalAccountId: account.id, externalId: id },
        });
      }
      this.invalidate(account.id);
      return null;
    } catch (err) {
      this.log.warn(
        `Falha ao copiar para o calendário de ${account.address}: ${(err as Error).message}`,
      );
      return err instanceof CalendarPermissionError
        ? `O Connecta ainda não tem autorização para o calendário de ${account.address}. Use "Ligar de novo".`
        : `Não foi possível guardar no calendário de ${account.address}: ${(err as Error).message}`;
    }
  }

  private async dropExternal(it: CalendarItem) {
    if (!it.externalId || !it.externalAccountId) return;
    const account = await this.prisma.emailAccount.findUnique({
      where: { id: it.externalAccountId },
    });
    if (!account) return;
    try {
      const token = await this.accounts.accessToken(account);
      if (account.provider === 'google') await googleDelete(token, it.externalId);
      else await graphDelete(token, it.externalId);
    } catch (err) {
      this.log.warn(
        `Falha ao apagar do calendário de ${account.address}: ${(err as Error).message}`,
      );
    }
    this.invalidate(account.id);
  }

  private async syncTarget(userId: string, syncTo: unknown) {
    if (typeof syncTo !== 'string' || !syncTo) return null;
    const acc = await this.prisma.emailAccount.findFirst({
      where: { id: syncTo, userId, provider: { in: ['google', 'microsoft'] } },
    });
    if (!acc) throw new BadRequestException('Conta de calendário desconhecida.');
    return acc;
  }

  private parse(body: Record<string, unknown>, partial = false) {
    const out: Partial<CalendarItem> = {};
    const str = (v: unknown, max: number) =>
      typeof v === 'string' ? v.trim().slice(0, max) : undefined;
    if (!partial || body.kind !== undefined) out.kind = body.kind === 'task' ? 'task' : 'event';
    if (!partial || body.title !== undefined) {
      const t = str(body.title, 300);
      if (!t) throw new BadRequestException('Escreva um título.');
      out.title = t;
    }
    if (body.notes !== undefined) out.notes = str(body.notes, 5000) || null;
    if (body.location !== undefined) out.location = str(body.location, 300) || null;
    if (!partial || body.start !== undefined) {
      const d = new Date(String(body.start));
      if (Number.isNaN(d.getTime())) throw new BadRequestException('Data de início inválida.');
      out.start = d;
    }
    if (body.end !== undefined) {
      if (body.end === null || body.end === '') out.end = null;
      else {
        const d = new Date(String(body.end));
        if (Number.isNaN(d.getTime())) throw new BadRequestException('Data de fim inválida.');
        out.end = d;
      }
    }
    if (body.allDay !== undefined) out.allDay = body.allDay === true;
    if (body.done !== undefined) out.done = body.done === true;
    if (body.priority !== undefined)
      out.priority = Math.max(0, Math.min(4, Number(body.priority) || 0));
    if (body.reminderMinutes !== undefined) {
      const n = Number(body.reminderMinutes);
      out.reminderMinutes =
        body.reminderMinutes === null || body.reminderMinutes === '' || Number.isNaN(n)
          ? null
          : Math.max(0, Math.min(10080, n));
      out.reminderSentAt = null; // novo lembrete
    }
    if (out.start && out.end && out.end < out.start)
      throw new BadRequestException('O fim não pode ser antes do início.');
    return out;
  }

  async list(userId: string, from: Date, to: Date) {
    const items = await this.prisma.calendarItem.findMany({
      where: {
        userId,
        OR: [{ start: { gte: from, lt: to } }, { end: { gt: from }, start: { lt: to } }],
      },
      orderBy: [{ allDay: 'desc' }, { start: 'asc' }],
    });
    // Tarefas por fazer com data já passada (aparecem como "Atrasadas").
    const overdue = await this.prisma.calendarItem.findMany({
      where: { userId, kind: 'task', done: false, start: { lt: startOfToday() } },
      orderBy: { start: 'asc' },
      take: 50,
    });
    const ext = await this.external(userId, from, to);
    // Os compromissos que o próprio Connecta lá guardou não aparecem duas vezes.
    const mine = new Set(items.filter((i) => i.externalId).map((i) => i.externalId));
    return {
      items,
      overdue,
      external: ext.events.filter((e) => !mine.has(e.externalId)),
      warnings: ext.warnings,
    };
  }

  async create(userId: string, body: Record<string, unknown>) {
    const data = this.parse(body);
    let emailMessageId: string | null = null;
    let emailSubject: string | null = null;
    if (typeof body.emailMessageId === 'string') {
      const m = await this.prisma.emailMessage.findFirst({
        where: { id: body.emailMessageId, account: { userId } },
        select: { id: true, subject: true },
      });
      if (m) {
        emailMessageId = m.id;
        emailSubject = m.subject;
      }
    }
    const target = data.kind === 'event' ? await this.syncTarget(userId, body.syncTo) : null;
    const created = await this.prisma.calendarItem.create({
      data: {
        userId,
        kind: data.kind!,
        title: data.title!,
        start: data.start!,
        end: data.end ?? null,
        allDay: data.allDay ?? false,
        notes: data.notes ?? null,
        location: data.location ?? null,
        priority: data.priority ?? 0,
        reminderMinutes: data.reminderMinutes ?? null,
        emailMessageId,
        emailSubject,
      },
    });
    const syncError = target ? await this.pushExternal(created, target) : null;
    return { ...created, syncError };
  }

  private async own(userId: string, id: string) {
    const it = await this.prisma.calendarItem.findFirst({ where: { id, userId } });
    if (!it) throw new NotFoundException('Item do calendário não encontrado.');
    return it;
  }

  async update(userId: string, id: string, body: Record<string, unknown>) {
    const before = await this.own(userId, id);
    const updated = await this.prisma.calendarItem.update({
      where: { id },
      data: this.parse(body, true),
    });
    let syncError: string | null = null;
    if (body.syncTo !== undefined) {
      const target = updated.kind === 'event' ? await this.syncTarget(userId, body.syncTo) : null;
      // Mudou de calendário (ou deixou de ter cópia): apaga a cópia antiga.
      if (before.externalId && before.externalAccountId !== target?.id) {
        await this.dropExternal(before);
        await this.prisma.calendarItem.update({
          where: { id },
          data: { externalAccountId: null, externalId: null },
        });
      }
      if (target) {
        const fresh = await this.prisma.calendarItem.findUniqueOrThrow({ where: { id } });
        syncError = await this.pushExternal(fresh, target);
      }
    } else if (updated.externalId && updated.externalAccountId) {
      const acc = await this.prisma.emailAccount.findUnique({
        where: { id: updated.externalAccountId },
      });
      if (acc) syncError = await this.pushExternal(updated, acc);
    }
    return { ...updated, syncError };
  }

  async remove(userId: string, id: string) {
    const it = await this.own(userId, id);
    await this.dropExternal(it);
    await this.prisma.calendarItem.delete({ where: { id } });
  }

  async byEmail(userId: string, emailMessageId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(emailMessageId)) return [];
    return this.prisma.calendarItem.findMany({
      where: { userId, emailMessageId },
      orderBy: [{ done: 'asc' }, { start: 'asc' }],
    });
  }

  async openTaskEmails(userId: string): Promise<string[]> {
    const rows = await this.prisma.calendarItem.findMany({
      where: { userId, kind: 'task', done: false, emailMessageId: { not: null } },
      select: { emailMessageId: true },
      distinct: ['emailMessageId'],
    });
    return rows.map((r) => r.emailMessageId!);
  }

  /** O utilizador viu o lembrete e carregou em OK. */
  async dismissReminder(userId: string, id: string) {
    await this.own(userId, id);
    await this.prisma.calendarItem.update({ where: { id }, data: { reminderSentAt: new Date() } });
  }

  /**
   * Lembretes que já deviam ter tocado e ainda não foram confirmados com OK.
   * Continuam a aparecer (em qualquer página aberta) até serem confirmados.
   */
  async dueReminders(userId: string) {
    const now = new Date();
    const candidates = await this.prisma.calendarItem.findMany({
      where: {
        userId,
        reminderMinutes: { not: null },
        reminderSentAt: null,
        done: false,
        start: {
          gt: new Date(now.getTime() - 24 * 3600_000),
          lt: new Date(now.getTime() + 7 * 24 * 3600_000),
        },
      },
    });
    return candidates.filter(
      (c) => c.start.getTime() - (c.reminderMinutes ?? 0) * 60_000 <= now.getTime(),
    );
  }
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
