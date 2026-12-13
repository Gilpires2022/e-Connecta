import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { AuthGuard } from '../auth/auth.guard';
import type { PublicUser } from '../auth/auth.service';
import { AccountsService } from './accounts.service';
import type { OAuthProviderId } from './oauth-providers';

type AuthedRequest = Request & { user: PublicUser };

function webUrl(path: string): string {
  return `${process.env.WEB_PUBLIC_URL ?? 'http://localhost:3300'}${path}`;
}

@Controller()
export class AccountsController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly audit: AuditService,
  ) {}

  @Get('accounts')
  @UseGuards(AuthGuard)
  async list(@Req() req: AuthedRequest) {
    return {
      accounts: await this.accounts.list(req.user.id),
      providers: this.accounts.providers(),
    };
  }

  @Post('accounts/imap')
  @UseGuards(AuthGuard)
  async connectImap(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const account = await this.accounts.connectImap(req.user.id, body ?? {});
    void this.audit.record({ action: 'conta.ligar', userId: req.user.id, req, detail: 'imap' });
    return { account };
  }

  @Post('accounts/:id/test')
  @UseGuards(AuthGuard)
  async test(@Req() req: AuthedRequest, @Param('id') id: string) {
    return { account: await this.accounts.test(req.user.id, id) };
  }

  @Delete('accounts/:id')
  @UseGuards(AuthGuard)
  async remove(@Req() req: AuthedRequest, @Param('id') id: string) {
    await this.accounts.remove(req.user.id, id);
    void this.audit.record({ action: 'conta.desligar', userId: req.user.id, req, detail: id });
    return { ok: true };
  }

  /** O site abre este endereço; respondemos com um salto para a página de autorização. */
  @Get('accounts/connect/:provider')
  @UseGuards(AuthGuard)
  async start(
    @Req() req: AuthedRequest,
    @Param('provider') provider: string,
    @Res() res: Response,
  ) {
    if (provider !== 'google' && provider !== 'microsoft') {
      return res.redirect(webUrl('/contas?erro=' + encodeURIComponent('Fornecedor desconhecido.')));
    }
    try {
      res.redirect(await this.accounts.startOAuth(req.user.id, provider));
    } catch (err) {
      res.redirect(webUrl('/contas?erro=' + encodeURIComponent((err as Error).message)));
    }
  }

  /** Regresso do Google/Microsoft (os endereços registados nas consolas de cada um). */
  @Get(['auth/google/callback', 'auth/microsoft/callback'])
  async callback(
    @Req() req: Request,
    @Query('state') state: string,
    @Query('code') code: string,
    @Query('error') error: string,
    @Query('error_description') errorDescription: string,
    @Res() res: Response,
  ) {
    const provider: OAuthProviderId = req.path.includes('google') ? 'google' : 'microsoft';
    if (error || !code || !state) {
      const msg =
        error === 'access_denied'
          ? 'A autorização foi cancelada.'
          : errorDescription || error || 'Resposta incompleta do fornecedor.';
      return res.redirect(webUrl('/contas?erro=' + encodeURIComponent(msg)));
    }
    try {
      const account = await this.accounts.finishOAuth(provider, state, code);
      void this.audit.record({
        action: 'conta.ligar',
        req,
        detail: `${provider}:${account.address}`,
      });
      res.redirect(webUrl('/contas?ligada=' + encodeURIComponent(account.address)));
    } catch (err) {
      res.redirect(webUrl('/contas?erro=' + encodeURIComponent((err as Error).message)));
    }
  }
}
