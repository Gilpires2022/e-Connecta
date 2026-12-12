import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import type { PublicUser } from '../auth/auth.service';
import { CalendarService } from './calendar.service';

type AuthedRequest = Request & { user: PublicUser };

@Controller('calendar')
@UseGuards(AuthGuard)
export class CalendarController {
  constructor(private readonly cal: CalendarService) {}

  @Get()
  list(@Req() req: AuthedRequest, @Query('from') from: string, @Query('to') to: string) {
    const f = new Date(from);
    const t = new Date(to);
    if (Number.isNaN(f.getTime()) || Number.isNaN(t.getTime()) || t <= f) {
      throw new BadRequestException('Intervalo de datas inválido.');
    }
    return this.cal.list(req.user.id, f, t);
  }

  /** Tarefas e compromissos criados a partir de um e-mail. */
  @Get('by-email/:id')
  byEmail(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.cal.byEmail(req.user.id, id);
  }

  /** E-mails que têm tarefas por fazer (para mostrar ✅ na lista). */
  @Get('tasks/emails')
  openTaskEmails(@Req() req: AuthedRequest) {
    return this.cal.openTaskEmails(req.user.id);
  }

  @Get('reminders/due')
  reminders(@Req() req: AuthedRequest) {
    return this.cal.dueReminders(req.user.id);
  }

  @Post(':id/dismiss')
  async dismiss(@Req() req: AuthedRequest, @Param('id') id: string) {
    await this.cal.dismissReminder(req.user.id, id);
    return { ok: true };
  }

  @Post()
  create(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    return this.cal.create(req.user.id, body ?? {});
  }

  @Put(':id')
  update(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.cal.update(req.user.id, id, body ?? {});
  }

  @Delete(':id')
  async remove(@Req() req: AuthedRequest, @Param('id') id: string) {
    await this.cal.remove(req.user.id, id);
    return { ok: true };
  }
}
