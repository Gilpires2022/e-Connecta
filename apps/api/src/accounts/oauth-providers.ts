import { createHash, randomBytes } from 'node:crypto';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from 'dotenv';

/** Tokens OAuth guardados (cifrados) em EmailAccount.credentials. */
export interface OAuthTokens {
  accessToken: string;
  refreshToken: string;
  /** Instante (ms) em que o accessToken expira. */
  expiresAt: number;
}

export type OAuthProviderId = 'google' | 'microsoft';

interface ProviderConfig {
  authUrl: string;
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string[];
  extraAuthParams: Record<string, string>;
}

// Volta a ler o .env quando ele muda, para que chaves novas (pnpm chaves) funcionem sem reiniciar.
const ENV_PATH = resolve(__dirname, '../../../../.env');
let envMtime = 0;

function env(name: string): string {
  try {
    const mtime = statSync(ENV_PATH).mtimeMs;
    if (mtime !== envMtime) {
      envMtime = mtime;
      config({ path: ENV_PATH, override: true, quiet: true });
    }
  } catch {
    // Sem .env legível: usa o que já estiver carregado.
  }
  return (process.env[name] ?? '').trim();
}

export function providerConfig(id: OAuthProviderId): ProviderConfig {
  if (id === 'google') {
    return {
      authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      clientId: env('GOOGLE_CLIENT_ID'),
      clientSecret: env('GOOGLE_CLIENT_SECRET'),
      redirectUri: env('GOOGLE_REDIRECT_URI') || 'http://localhost:4000/auth/google/callback',
      // gmail.modify: ler, organizar e enviar (sem apagar definitivamente).
      // calendar.events: ler e criar compromissos no Google Calendar.
      scopes: [
        'openid',
        'email',
        'https://www.googleapis.com/auth/gmail.modify',
        'https://www.googleapis.com/auth/calendar.events',
      ],
      extraAuthParams: {
        access_type: 'offline',
        prompt: 'consent',
        include_granted_scopes: 'true',
      },
    };
  }
  const tenant = env('MICROSOFT_TENANT_ID') || 'common';
  return {
    authUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
    tokenUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
    clientId: env('MICROSOFT_CLIENT_ID'),
    clientSecret: env('MICROSOFT_CLIENT_SECRET'),
    redirectUri: env('MICROSOFT_REDIRECT_URI') || 'http://localhost:4000/auth/microsoft/callback',
    scopes: [
      'openid',
      'email',
      'offline_access',
      'https://graph.microsoft.com/User.Read',
      'https://graph.microsoft.com/Mail.ReadWrite',
      'https://graph.microsoft.com/Mail.Send',
      'https://graph.microsoft.com/Calendars.ReadWrite',
    ],
    // Deixa escolher outra conta (Hotmail ou IPBeja) em vez de entrar automaticamente na última.
    extraAuthParams: { prompt: 'select_account' },
  };
}

export function isConfigured(id: OAuthProviderId): boolean {
  const c = providerConfig(id);
  return Boolean(c.clientId && c.clientSecret);
}

export function newPkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

export function buildAuthUrl(id: OAuthProviderId, state: string, challenge: string): string {
  const c = providerConfig(id);
  const params = new URLSearchParams({
    client_id: c.clientId,
    redirect_uri: c.redirectUri,
    response_type: 'code',
    scope: c.scopes.join(' '),
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    ...c.extraAuthParams,
  });
  return `${c.authUrl}?${params.toString()}`;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  /** Permissões efetivamente concedidas, separadas por espaços. */
  scope?: string;
  error?: string;
  error_description?: string;
}

async function tokenRequest(
  id: OAuthProviderId,
  body: Record<string, string>,
): Promise<TokenResponse> {
  const c = providerConfig(id);
  const res = await fetch(c.tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, ...body }),
  });
  const data = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Erro ${res.status} ao obter tokens.`);
  }
  return data;
}

export async function exchangeCode(
  id: OAuthProviderId,
  code: string,
  verifier: string,
): Promise<OAuthTokens> {
  const c = providerConfig(id);
  const data = await tokenRequest(id, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: c.redirectUri,
    code_verifier: verifier,
  });
  // O Google deixa desmarcar permissões no ecrã de consentimento. Sem a do Gmail, não há nada a fazer.
  if (
    id === 'google' &&
    data.scope &&
    !data.scope.split(' ').includes('https://www.googleapis.com/auth/gmail.modify')
  ) {
    throw new Error(
      'O Google não deu acesso ao Gmail: a caixa de permissão do Gmail (ler, escrever e enviar emails) ' +
        'ficou desmarcada. Clique em Ligar de novo e marque todas as caixas antes de Continuar.',
    );
  }
  if (!data.refresh_token) {
    throw new Error(
      'O fornecedor não devolveu autorização permanente (refresh token). Tente ligar a conta de novo.',
    );
  }
  return {
    accessToken: data.access_token!,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
}

export async function refreshTokens(
  id: OAuthProviderId,
  tokens: OAuthTokens,
): Promise<OAuthTokens> {
  const data = await tokenRequest(id, {
    grant_type: 'refresh_token',
    refresh_token: tokens.refreshToken,
  });
  return {
    accessToken: data.access_token!,
    // A Microsoft roda o refresh token; a Google normalmente mantém o mesmo.
    refreshToken: data.refresh_token ?? tokens.refreshToken,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
}

/** Descobre o endereço de e-mail e o nome da conta acabada de autorizar. */
export async function fetchProfile(
  id: OAuthProviderId,
  accessToken: string,
): Promise<{ address: string; displayName?: string }> {
  const headers = { authorization: `Bearer ${accessToken}` };
  if (id === 'google') {
    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', { headers });
    const data = (await res.json()) as { emailAddress?: string; error?: { message?: string } };
    if (!res.ok || !data.emailAddress)
      throw new Error(data.error?.message ?? 'Não foi possível ler o perfil do Gmail.');
    return { address: data.emailAddress.toLowerCase() };
  }
  const res = await fetch(
    'https://graph.microsoft.com/v1.0/me?$select=displayName,mail,userPrincipalName',
    {
      headers,
    },
  );
  const data = (await res.json()) as {
    displayName?: string;
    mail?: string;
    userPrincipalName?: string;
    error?: { message?: string };
  };
  const address = data.mail || data.userPrincipalName;
  if (!res.ok || !address)
    throw new Error(data.error?.message ?? 'Não foi possível ler o perfil da Microsoft.');
  return { address: address.toLowerCase(), displayName: data.displayName };
}

/** Confirma que a caixa de correio responde (usado no botão "Testar"). */
export async function checkMailbox(id: OAuthProviderId, accessToken: string): Promise<void> {
  const url =
    id === 'google'
      ? 'https://gmail.googleapis.com/gmail/v1/users/me/labels/INBOX'
      : 'https://graph.microsoft.com/v1.0/me/mailFolders/inbox?$select=totalItemCount';
  const res = await fetch(url, { headers: { authorization: `Bearer ${accessToken}` } });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(data.error?.message ?? `A caixa de correio respondeu com erro ${res.status}.`);
  }
}
