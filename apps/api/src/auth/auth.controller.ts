import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { maskEmail } from '../audit/redact';
import { AuthGuard } from './auth.guard';
import { AuthService, PublicUser } from './auth.service';
import { clearFailures, isBlocked, recordFailure } from './login-limiter';
import { SESSION_COOKIE } from './session';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  private setCookie(res: Response, token: string, expiresAt: Date) {
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      expires: expiresAt,
      path: '/',
    });
  }

  @Get('status')
  async status(@Req() req: Request) {
    const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
    const user = token ? await this.auth.userForToken(token) : null;
    return { needsSetup: await this.auth.needsSetup(), user };
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('setup')
  async setup(
    @Body() body: Record<string, unknown>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.auth.setup({
      email: body?.email,
      name: body?.name,
      password: body?.password,
    });
    const { token, expiresAt } = await this.auth.createSession(user.id, req.get('user-agent'));
    this.setCookie(res, token, expiresAt);
    void this.audit.record({ action: 'auth.setup', userId: user.id, req });
    return { user };
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: Record<string, unknown>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const key = req.ip ?? 'desconhecido';
    if (isBlocked(key)) {
      void this.audit.record({ action: 'auth.login.bloqueado', ok: false, req });
      throw new HttpException(
        'Demasiadas tentativas falhadas. Espere 15 minutos e tente de novo.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    let user: PublicUser;
    try {
      user = await this.auth.checkPassword(body?.email, body?.password);
    } catch (e) {
      if (e instanceof UnauthorizedException) {
        recordFailure(key);
        const typed = typeof body?.email === 'string' ? body.email.trim().slice(0, 100) : '';
        const masked = maskEmail(typed);
        void this.audit.record({
          action: 'auth.login',
          ok: false,
          req,
          detail: masked !== typed ? masked : 'e-mail inválido',
        });
      }
      throw e;
    }
    clearFailures(key);
    const { token, expiresAt } = await this.auth.createSession(user.id, req.get('user-agent'));
    this.setCookie(res, token, expiresAt);
    void this.audit.record({ action: 'auth.login', userId: user.id, req });
    return { user };
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
    if (token) {
      const user = await this.auth.userForToken(token);
      await this.auth.destroySession(token);
      void this.audit.record({ action: 'auth.logout', userId: user?.id, req });
    }
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@Req() req: Request & { user: PublicUser }) {
    return { user: req.user };
  }
}
