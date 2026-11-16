import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { PrismaService } from '../prisma/prisma.service';
import { hashToken, newSessionToken, SESSION_TTL_MS } from './session';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
}

const MIN_PASSWORD = 10;

function normaliseEmail(email: unknown): string {
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw new BadRequestException('Endereço de e-mail inválido.');
  }
  return email.trim().toLowerCase();
}

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  /** Há algum utilizador criado? Se não houver, o site mostra o ecrã de primeira configuração. */
  async needsSetup(): Promise<boolean> {
    return (await this.prisma.user.count()) === 0;
  }

  /** Cria o primeiro (e, por agora, único) utilizador. Só funciona enquanto não existir nenhum. */
  async setup(input: { email: unknown; name: unknown; password: unknown }): Promise<PublicUser> {
    if (!(await this.needsSetup())) {
      throw new ConflictException('A conta já foi criada. Use o ecrã de entrada.');
    }
    const email = normaliseEmail(input.email);
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name) throw new BadRequestException('Indique o seu nome.');
    if (typeof input.password !== 'string' || input.password.length < MIN_PASSWORD) {
      throw new BadRequestException(
        `A palavra-passe precisa de pelo menos ${MIN_PASSWORD} caracteres.`,
      );
    }
    const user = await this.prisma.user.create({
      data: { email, name, passwordHash: await hash(input.password) },
    });
    return { id: user.id, email: user.email, name: user.name };
  }

  async checkPassword(emailRaw: unknown, password: unknown): Promise<PublicUser> {
    const email = typeof emailRaw === 'string' ? emailRaw.trim().toLowerCase() : '';
    const user = email ? await this.prisma.user.findUnique({ where: { email } }) : null;
    const ok = user && typeof password === 'string' && (await verify(user.passwordHash, password));
    if (!user || !ok) throw new UnauthorizedException('E-mail ou palavra-passe errados.');
    return { id: user.id, email: user.email, name: user.name };
  }

  async createSession(
    userId: string,
    userAgent?: string,
  ): Promise<{ token: string; expiresAt: Date }> {
    const token = newSessionToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await this.prisma.session.create({
      data: { tokenHash: hashToken(token), userId, expiresAt, userAgent: userAgent?.slice(0, 300) },
    });
    return { token, expiresAt };
  }

  async userForToken(token: string): Promise<PublicUser | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (!session) return null;
    if (session.expiresAt < new Date()) {
      await this.prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      return null;
    }
    // Atualiza "visto pela última vez" no máximo uma vez por hora.
    if (Date.now() - session.lastSeenAt.getTime() > 60 * 60 * 1000) {
      await this.prisma.session.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date() },
      });
    }
    const { id, email, name } = session.user;
    return { id, email, name };
  }

  async destroySession(token: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
}
