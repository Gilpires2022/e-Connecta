import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { EmailAccount } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { open, seal } from '../vault/vault';
import { ImapSmtpInput, IMAP_PRESETS, testImap, testSmtp } from './imap-smtp';
import {
  buildAuthUrl,
  checkMailbox,
  exchangeCode,
  fetchProfile,
  isConfigured,
  newPkce,
  OAuthProviderId,
  OAuthTokens,
  refreshTokens,
} from './oauth-providers';

const STATE_TTL_MS = 10 * 60 * 1000;

/** O que o site pode ver de uma conta: nunca as credenciais. */
export interface PublicAccount {
  id: string;
  provider: EmailAccount['provider'];
  address: string;
  displayName: string | null;
  status: EmailAccount['status'];
  lastError: string | null;
  lastCheckedAt: Date | null;
  imapHost: string | null;
  smtpHost: string | null;
}

function toPublic(a: EmailAccount): PublicAccount {
  return {
    id: a.id,
    provider: a.provider,
    address: a.address,
    displayName: a.displayName,
    status: a.status,
    lastError: a.lastError,
    lastCheckedAt: a.lastCheckedAt,
    imapHost: a.imapHost,
    smtpHost: a.smtpHost,
  };
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<PublicAccount[]> {
    const rows = await this.prisma.emailAccount.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toPublic);
  }

  providers() {
    return {
      google: isConfigured('google'),
      microsoft: isConfigured('microsoft'),
      imapPresets: IMAP_PRESETS,
    };
  }

  async remove(userId: string, id: string): Promise<void> {
    // As marcas de sincronização não têm relação no Prisma (sem cascade): apagam-se aqui,
    // na mesma transação, e só depois de confirmar que a conta é do utilizador.
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.emailAccount.deleteMany({ where: { id, userId } });
      if (!count) throw new NotFoundException('Conta não encontrada.');
      await tx.syncState.deleteMany({ where: { accountId: id } });
    });
  }

  // ---------- IMAP/SMTP ----------

  private parseImapInput(body: Record<string, unknown>): ImapSmtpInput {
    const address = str(body.address).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))
      throw new BadRequestException('Endereço de e-mail inválido.');
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password) throw new BadRequestException('Indique a palavra-passe da conta.');
    const preset = IMAP_PRESETS[address.split('@')[1] ?? ''];
    const imapHost = str(body.imapHost) || preset?.imapHost || '';
    const smtpHost = str(body.smtpHost) || preset?.smtpHost || '';
    const imapPort = Number(body.imapPort) || preset?.imapPort || 993;
    const smtpPort = Number(body.smtpPort) || preset?.smtpPort || 465;
    const smtpSecurity =
      body.smtpSecurity === 'starttls' || smtpPort === 587 ? 'starttls' : 'ssl-tls';
    if (!imapHost || !smtpHost) throw new BadRequestException('Indique os servidores IMAP e SMTP.');
    // Só portas seguras (secção 4): IMAP 993; SMTP 465 (SSL/TLS) ou 587 (STARTTLS).
    if (imapPort !== 993)
      throw new BadRequestException('Por segurança, o IMAP tem de usar a porta 993 (SSL/TLS).');
    if (smtpPort !== 465 && smtpPort !== 587) {
      throw new BadRequestException(
        'Por segurança, o SMTP tem de usar a porta 465 (SSL/TLS) ou 587 (STARTTLS).',
      );
    }
    return {
      address,
      username: str(body.username) || address,
      password,
      imapHost,
      imapPort,
      smtpHost,
      smtpPort,
      smtpSecurity,
    };
  }

  /** Testa IMAP e SMTP e só guarda a conta se ambos funcionarem. */
  async connectImap(userId: string, body: Record<string, unknown>): Promise<PublicAccount> {
    const input = this.parseImapInput(body);
    try {
      await testImap(input);
      await testSmtp(input);
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
    const data = {
      provider: 'imap' as const,
      displayName: str(body.displayName) || null,
      credentials: seal({ username: input.username, password: input.password }),
      imapHost: input.imapHost,
      imapPort: input.imapPort,
      smtpHost: input.smtpHost,
      smtpPort: input.smtpPort,
      smtpSecurity: input.smtpSecurity,
      status: 'connected' as const,
      lastError: null,
      lastCheckedAt: new Date(),
    };
    const row = await this.prisma.emailAccount.upsert({
      where: { userId_address: { userId, address: input.address } },
      create: { userId, address: input.address, ...data },
      update: data,
    });
    return toPublic(row);
  }

  // ---------- OAuth (Google e Microsoft) ----------

  async startOAuth(userId: string, provider: OAuthProviderId): Promise<string> {
    if (!isConfigured(provider)) {
      const name = provider === 'google' ? 'GOOGLE' : 'MICROSOFT';
      throw new BadRequestException(
        `Falta configurar ${name}_CLIENT_ID e ${name}_CLIENT_SECRET no ficheiro .env.`,
      );
    }
    await this.prisma.oAuthState.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - STATE_TTL_MS) } },
    });
    const state = randomBytes(24).toString('base64url');
    const { verifier, challenge } = newPkce();
    await this.prisma.oAuthState.create({ data: { state, userId, provider, verifier } });
    return buildAuthUrl(provider, state, challenge);
  }

  /** Recebe o regresso do Google/Microsoft, guarda os tokens cifrados e devolve a conta. */
  async finishOAuth(
    provider: OAuthProviderId,
    state: string,
    code: string,
  ): Promise<PublicAccount> {
    const pending = await this.prisma.oAuthState.findUnique({ where: { state } });
    if (pending) await this.prisma.oAuthState.delete({ where: { state } });
    if (
      !pending ||
      pending.provider !== provider ||
      Date.now() - pending.createdAt.getTime() > STATE_TTL_MS
    ) {
      throw new Error('O pedido de ligação expirou ou não é válido. Tente de novo.');
    }
    const tokens = await exchangeCode(provider, code, pending.verifier);
    const profile = await fetchProfile(provider, tokens.accessToken);
    const data = {
      provider,
      displayName: profile.displayName ?? null,
      credentials: seal(tokens),
      status: 'connected' as const,
      lastError: null,
      lastCheckedAt: new Date(),
    };
    const row = await this.prisma.emailAccount.upsert({
      where: { userId_address: { userId: pending.userId, address: profile.address } },
      create: { userId: pending.userId, address: profile.address, ...data },
      update: data,
    });
    return toPublic(row);
  }

  /** Devolve um access token válido, renovando-o se estiver quase a expirar. */
  async accessToken(account: EmailAccount): Promise<string> {
    if (account.provider === 'imap') throw new Error('Conta IMAP não usa tokens.');
    let tokens = open<OAuthTokens>(account.credentials);
    if (tokens.expiresAt - Date.now() < 2 * 60 * 1000) {
      tokens = await refreshTokens(account.provider, tokens);
      await this.prisma.emailAccount.update({
        where: { id: account.id },
        data: { credentials: seal(tokens) },
      });
    }
    return tokens.accessToken;
  }

  // ---------- Teste ----------

  async test(userId: string, id: string): Promise<PublicAccount> {
    const account = await this.prisma.emailAccount.findFirst({ where: { id, userId } });
    if (!account) throw new NotFoundException('Conta não encontrada.');
    let lastError: string | null = null;
    try {
      if (account.provider === 'imap') {
        const creds = open<{ username: string; password: string }>(account.credentials);
        const input: ImapSmtpInput = {
          address: account.address,
          username: creds.username,
          password: creds.password,
          imapHost: account.imapHost!,
          imapPort: account.imapPort!,
          smtpHost: account.smtpHost!,
          smtpPort: account.smtpPort!,
          smtpSecurity: account.smtpSecurity === 'starttls' ? 'starttls' : 'ssl-tls',
        };
        await testImap(input);
        await testSmtp(input);
      } else {
        await checkMailbox(account.provider, await this.accessToken(account));
      }
    } catch (err) {
      lastError = (err as Error).message;
    }
    const row = await this.prisma.emailAccount.update({
      where: { id: account.id },
      data: { status: lastError ? 'error' : 'connected', lastError, lastCheckedAt: new Date() },
    });
    return toPublic(row);
  }
}
