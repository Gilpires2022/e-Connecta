import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import type { PublicUser } from '../auth/auth.service';
import { MailService } from './mail.service';

type AuthedRequest = Request & { user: PublicUser };
const ACTIONS = new Set(['read', 'unread', 'star', 'unstar', 'archive', 'trash']);

@Controller('mail')
@UseGuards(AuthGuard)
export class MailController {
  constructor(private readonly mail: MailService) {}

  @Get('inbox')
  inbox(
    @Req() req: AuthedRequest,
    @Query('account') account?: string,
    @Query('unread') unread?: string,
    @Query('starred') starred?: string,
    @Query('q') q?: string,
  ) {
    return this.mail.list(req.user.id, {
      accountId: account || undefined,
      unread: unread === '1',
      starred: starred === '1',
      q: q?.trim() || undefined,
    });
  }

  @Post('sync')
  @HttpCode(200)
  async sync(@Req() req: AuthedRequest) {
    await this.mail.syncAll(req.user.id);
    return { ok: true };
  }

  @Get('messages/:id')
  get(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.mail.get(req.user.id, id);
  }

  @Post('messages/:id/reply')
  @HttpCode(200)
  async reply(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    await this.mail.reply(req.user.id, id, {
      text: body?.text,
      replyAll: body?.replyAll,
      to: body?.to,
      cc: body?.cc,
    });
    return { ok: true };
  }

  @Post('messages/:id/:action')
  @HttpCode(200)
  async act(@Req() req: AuthedRequest, @Param('id') id: string, @Param('action') action: string) {
    if (!ACTIONS.has(action)) throw new BadRequestException('Ação desconhecida.');
    await this.mail.act(req.user.id, id, action as 'read');
    return { ok: true };
  }

}

/** Sem AuthGuard: o iframe isolado (sandbox) não envia o cookie de sessão. O hash não é adivinhável sem o URL. */
@Controller('mail')
export class MailImageController {
  constructor(private readonly mail: MailService) {}

  /** Imagem descarregada pelo servidor (nunca pedida diretamente ao remetente). */
  @Get('image/:hash')
  async image(@Param('hash') hash: string, @Res() res: Response) {
    if (!/^[0-9a-f]{20,64}$/.test(hash)) throw new NotFoundException();
    const img = await this.mail.image(hash);
    if (!img) throw new NotFoundException();
    res.setHeader('content-type', img.contentType);
    res.setHeader('cache-control', 'private, max-age=31536000, immutable');
    res.setHeader('x-content-type-options', 'nosniff');
    res.send(Buffer.from(img.data));
  }
}
