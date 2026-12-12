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
  UploadedFile,
  UseGuards,
  UseInterceptors,
  Delete,
  Put,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import type { PublicUser } from '../auth/auth.service';
import { ArchiveService } from './archive.service';
import { FinderService } from './finder.service';
import { MailService } from './mail.service';
import { openLocally } from './open-local';
import { QuotaService } from './quota.service';
import { SignaturesService } from './signatures.service';

type AuthedRequest = Request & { user: PublicUser };

/** Tipo de imagem pelos primeiros bytes (PNG, JPEG, GIF, WebP, BMP). SVG nunca é mostrado. */
function imageType(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 4).toString('ascii') === 'GIF8') return 'image/gif';
  if (
    b.subarray(0, 4).toString('ascii') === 'RIFF' &&
    b.subarray(8, 12).toString('ascii') === 'WEBP'
  )
    return 'image/webp';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
  return null;
}
const ACTIONS = new Set(['read', 'unread', 'star', 'unstar', 'archive', 'trash', 'restore']);
const FOLDER_SET = new Set(['inbox', 'drafts', 'sent', 'archive', 'junk', 'trash']);
const WHERE_SET = new Set([
  '',
  'connecta',
  ...FOLDER_SET,
  'arquivo',
  'arquivo-recebidos',
  'arquivo-enviados',
]);

function sendDownload(res: Response, name: string, type: string, data: Buffer) {
  const safe = name.replace(/[\r\n"\\]/g, '_');
  res.setHeader('content-type', type);
  res.setHeader(
    'content-disposition',
    `attachment; filename="${safe.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
  );
  res.setHeader('x-content-type-options', 'nosniff');
  res.send(data);
}

/** Espaço das caixas: aviso aos 70% e "Apagar do servidor" (só mensagens já guardadas no arquivo). */
@Controller('mail/quota')
@UseGuards(AuthGuard)
export class QuotaController {
  constructor(private readonly quota: QuotaService) {}

  @Get()
  alerts(@Req() req: AuthedRequest) {
    return this.quota.alerts(req.user.id);
  }

  @Post(':accountId/clean')
  @HttpCode(200)
  clean(
    @Req() req: AuthedRequest,
    @Param('accountId') accountId: string,
    @Body() body: { corte?: string },
  ) {
    if (!body?.corte || !/^\d{4}-\d{2}-\d{2}$/.test(body.corte))
      throw new BadRequestException('Falta a data.');
    return this.quota.clean(req.user.id, accountId, body.corte);
  }

  @Post(':accountId/later')
  @HttpCode(200)
  later(@Req() req: AuthedRequest, @Param('accountId') accountId: string) {
    return this.quota.later(req.user.id, accountId);
  }
}

/** "Procurar mensagem": pastas do e-Connecta + arquivo de ficheiros .eml (só leitura). */
@Controller('mail')
@UseGuards(AuthGuard)
export class MailSearchController {
  constructor(
    private readonly finder: FinderService,
    private readonly archive: ArchiveService,
  ) {}

  @Get('search')
  search(@Req() req: AuthedRequest, @Query() q: Record<string, string | undefined>) {
    const where = q.where ?? '';
    return this.finder.find(req.user.id, {
      q: q.q?.trim().slice(0, 200) || undefined,
      scope: q.scope === 'subject' ? 'subject' : 'all',
      person: q.person?.trim().slice(0, 200) || undefined,
      accountId: q.account || undefined,
      where: WHERE_SET.has(where) ? where : '',
      from: q.from,
      to: q.to,
      attachments: q.attachments === '1',
    });
  }

  @Get('search/people')
  people(@Req() req: AuthedRequest) {
    return this.finder.people(req.user.id);
  }

  @Post('archive/refresh')
  @HttpCode(200)
  async refresh(@Req() req: AuthedRequest) {
    await this.archive.check(req.user.id);
    void this.archive.refresh(true).catch(() => undefined);
    return this.archive.status();
  }

  @Get('archive/messages/:id')
  async get(@Req() req: AuthedRequest, @Param('id') id: string) {
    await this.archive.check(req.user.id);
    return this.archive.get(id);
  }

  @Get('archive/messages/:id/eml')
  async eml(@Req() req: AuthedRequest, @Param('id') id: string, @Res() res: Response) {
    await this.archive.check(req.user.id);
    const f = await this.archive.raw(id);
    sendDownload(res, f.name, 'message/rfc822', f.data);
  }

  @Post('archive/messages/:id/reveal')
  @HttpCode(200)
  async reveal(@Req() req: AuthedRequest, @Param('id') id: string) {
    await this.archive.check(req.user.id);
    await this.archive.reveal(id);
    return { ok: true };
  }

  @Get('archive/messages/:id/attachments-zip')
  async zip(@Req() req: AuthedRequest, @Param('id') id: string, @Res() res: Response) {
    await this.archive.check(req.user.id);
    const z = await this.archive.attachmentsZip(id);
    sendDownload(res, z.name, 'application/zip', z.data);
  }

  /** Abre o anexo no Word/Excel/… deste computador. */
  @Post('archive/messages/:id/attachments/:attId/open')
  @HttpCode(200)
  async openAttachment(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('attId') attId: string,
  ) {
    await this.archive.check(req.user.id);
    const a = await this.archive.attachment(id, attId);
    await openLocally(a.filename, a.data);
    return { ok: true };
  }

  @Get('archive/messages/:id/attachments/:attId')
  async attachment(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('attId') attId: string,
    @Res() res: Response,
  ) {
    await this.archive.check(req.user.id);
    const a = await this.archive.attachment(id, attId);
    if (req.query.ver === '1') {
      const type = imageType(a.data);
      if (!type) {
        res.status(415).json({ message: 'Este anexo não é uma imagem.' });
        return;
      }
      res.setHeader('content-type', type);
      res.setHeader('content-disposition', 'inline');
      res.setHeader('content-security-policy', "default-src 'none'; sandbox");
      res.setHeader('x-content-type-options', 'nosniff');
      res.setHeader('cache-control', 'private, max-age=3600');
      res.send(a.data);
      return;
    }
    sendDownload(res, a.filename, 'application/octet-stream', a.data);
  }
}

@Controller('mail')
@UseGuards(AuthGuard)
export class MailController {
  constructor(private readonly mail: MailService) {}

  @Get('inbox')
  inbox(
    @Req() req: AuthedRequest,
    @Query('folder') folder?: string,
    @Query('account') account?: string,
    @Query('unread') unread?: string,
    @Query('starred') starred?: string,
    @Query('q') q?: string,
    @Query('all') all?: string,
    @Query('attachments') attachments?: string,
    @Query('days') days?: string,
  ) {
    return this.mail.list(req.user.id, {
      folder: folder && FOLDER_SET.has(folder) ? (folder as 'inbox') : 'inbox',
      accountId: account || undefined,
      unread: unread === '1',
      starred: starred === '1',
      q: q?.trim() || undefined,
      allFolders: all === '1',
      attachments: attachments === '1',
      days: Number(days) > 0 ? Math.min(Number(days), 3650) : undefined,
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

  @Get('compose-options')
  composeOptions(@Req() req: AuthedRequest) {
    return this.mail.composeOptions(req.user.id);
  }

  /** Mensagens selecionadas na lista → ficheiros .eml para anexar. */
  @Post('messages-as-attachments')
  @HttpCode(200)
  async messagesAsAttachments(@Req() req: AuthedRequest, @Body() body: { ids?: unknown }) {
    return this.mail.messagesAsUploads(req.user.id, body?.ids);
  }

  /** Guarda nos Rascunhos uma mensagem escrita e ainda não enviada. */
  @Post('drafts')
  @HttpCode(200)
  async saveDraft(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    return this.mail.saveDraft(req.user.id, body ?? {});
  }

  @Post('send')
  @HttpCode(200)
  async send(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    await this.mail.send(req.user.id, body ?? {});
    return { ok: true };
  }

  @Post('uploads')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 + 1 } }))
  upload(@Req() req: AuthedRequest, @UploadedFile() file: Express.Multer.File) {
    return this.mail.upload(req.user.id, file);
  }

  /** Pré-visualização de uma imagem colada no editor (só imagens). */
  @Get('uploads/:id')
  async uploadPreview(@Req() req: AuthedRequest, @Param('id') id: string, @Res() res: Response) {
    const u = await this.mail.uploadImage(req.user.id, id);
    res.setHeader('content-type', u.contentType);
    res.setHeader('cache-control', 'private, max-age=3600');
    res.setHeader('x-content-type-options', 'nosniff');
    res.send(Buffer.from(u.data));
  }

  @Delete('uploads/:id')
  async removeUpload(@Req() req: AuthedRequest, @Param('id') id: string) {
    await this.mail.removeUpload(req.user.id, id);
    return { ok: true };
  }

  /** Descarrega um anexo. Nunca é aberto no browser (Content-Disposition: attachment). */
  /** "Guardar todos": todos os anexos da mensagem num só ficheiro .zip. */
  @Get('messages/:id/attachments-zip')
  async attachmentsZip(@Req() req: AuthedRequest, @Param('id') id: string, @Res() res: Response) {
    const { name, data } = await this.mail.attachmentsZip(req.user.id, id);
    res.setHeader('content-type', 'application/zip');
    res.setHeader(
      'content-disposition',
      `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    );
    res.setHeader('x-content-type-options', 'nosniff');
    res.send(data);
  }

  /** Abre o anexo no Word/Excel/… deste computador. */
  @Post('messages/:id/attachments/:attId/open')
  @HttpCode(200)
  async openAttachment(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('attId') attId: string,
  ) {
    const a = await this.mail.attachment(req.user.id, id, attId);
    await openLocally(a.filename, a.data);
    return { ok: true };
  }

  @Get('messages/:id/attachments/:attId')
  async attachment(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('attId') attId: string,
    @Res() res: Response,
  ) {
    const a = await this.mail.attachment(req.user.id, id, attId);
    // ?ver=1 → mostrar no e-Connecta, só se for mesmo uma imagem (verificado pelo conteúdo, não pelo nome).
    if (req.query.ver === '1') {
      const type = imageType(a.data);
      if (!type) {
        res.status(415).json({ message: 'Este anexo não é uma imagem.' });
        return;
      }
      res.setHeader('content-type', type);
      res.setHeader('content-disposition', 'inline');
      res.setHeader('content-security-policy', "default-src 'none'; sandbox");
      res.setHeader('x-content-type-options', 'nosniff');
      res.setHeader('cache-control', 'private, max-age=3600');
      res.send(a.data);
      return;
    }
    const safe = a.filename.replace(/[\r\n"\\]/g, '_');
    res.setHeader('content-type', 'application/octet-stream');
    res.setHeader(
      'content-disposition',
      `attachment; filename="${safe.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(a.filename)}`,
    );
    res.setHeader('x-content-type-options', 'nosniff');
    res.send(a.data);
  }

  @Post('messages/:id/reply')
  @HttpCode(200)
  async reply(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    await this.mail.reply(req.user.id, id, body ?? {});
    return { ok: true };
  }

  @Post('messages/:id/forward')
  @HttpCode(200)
  async forward(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    await this.mail.forward(req.user.id, id, body ?? {});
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

@Controller('signatures')
@UseGuards(AuthGuard)
export class SignaturesController {
  constructor(private readonly sigs: SignaturesService) {}

  @Get()
  list(@Req() req: AuthedRequest) {
    return this.sigs.list(req.user.id);
  }

  @Post()
  create(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    return this.sigs.create(req.user.id, body ?? {});
  }

  @Put(':id')
  update(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.sigs.update(req.user.id, id, body ?? {});
  }

  @Delete(':id')
  async remove(@Req() req: AuthedRequest, @Param('id') id: string) {
    await this.sigs.remove(req.user.id, id);
    return { ok: true };
  }

  @Post('images')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 1024 * 1024 + 1 } }))
  addImage(@Req() req: AuthedRequest, @UploadedFile() file: Express.Multer.File) {
    return this.sigs.addImage(req.user.id, file);
  }

  @Get('images/:id')
  async image(@Req() req: AuthedRequest, @Param('id') id: string, @Res() res: Response) {
    const img = await this.sigs.image(req.user.id, id);
    res.setHeader('content-type', img.contentType);
    res.setHeader('cache-control', 'private, max-age=86400');
    res.setHeader('x-content-type-options', 'nosniff');
    res.send(Buffer.from(img.data));
  }
}
