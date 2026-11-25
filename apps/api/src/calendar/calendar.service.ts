import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CalendarItem } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** Calendário do Connecta: compromissos e tarefas (documento geral, secção 8). */
@Injectable()
export class CalendarService {
  constructor(private readonly prisma: PrismaService) {}

  private parse(body: Record<string, unknown>, partial = false) {
    const out: Partial<CalendarItem> = {};
    const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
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
    if (body.priority !== undefined) out.priority = Math.max(0, Math.min(4, Number(body.priority) || 0));
    if (body.reminderMinutes !== undefined) {
      const n = Number(body.reminderMinutes);
      out.reminderMinutes = body.reminderMinutes === null || body.reminderMinutes === '' || Number.isNaN(n) ? null : Math.max(0, Math.min(10080, n));
      out.reminderSentAt = null; // novo lembrete
    }
    if (out.start && out.end && out.end < out.start) throw new BadRequestException('O fim não pode ser antes do início.');
    return out;
  }

  async list(userId: string, from: Date, to: Date) {
    const items = await this.prisma.calendarItem.findMany({
      where: {
        userId,
        OR: [
          { start: { gte: from, lt: to } },
          { end: { gt: from }, start: { lt: to } },
        ],
      },
      orderBy: [{ allDay: 'desc' }, { start: 'asc' }],
    });
    // Tarefas por fazer com data já passada (aparecem como "Atrasadas").
    const overdue = await this.prisma.calendarItem.findMany({
      where: { userId, kind: 'task', done: false, start: { lt: startOfToday() } },
      orderBy: { start: 'asc' },
      take: 50,
    });
    return { items, overdue };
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
    return this.prisma.calendarItem.create({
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
  }

  private async own(userId: string, id: string) {
    const it = await this.prisma.calendarItem.findFirst({ where: { id, userId } });
    if (!it) throw new NotFoundException('Item do calendário não encontrado.');
    return it;
  }

  async update(userId: string, id: string, body: Record<string, unknown>) {
    await this.own(userId, id);
    return this.prisma.calendarItem.update({ where: { id }, data: this.parse(body, true) });
  }

  async remove(userId: string, id: string) {
    await this.own(userId, id);
    await this.prisma.calendarItem.delete({ where: { id } });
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
        start: { gt: new Date(now.getTime() - 24 * 3600_000), lt: new Date(now.getTime() + 7 * 24 * 3600_000) },
      },
    });
    return candidates.filter((c) => c.start.getTime() - (c.reminderMinutes ?? 0) * 60_000 <= now.getTime());
  }
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
