import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { SESSION_COOKIE } from './session';

/** Protege rotas: só passa quem tem uma sessão válida. Coloca o utilizador em req.user. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { user?: unknown }>();
    const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
    const user = token ? await this.auth.userForToken(token) : null;
    if (!user) throw new UnauthorizedException('Sessão inválida ou expirada.');
    req.user = user;
    return true;
  }
}
