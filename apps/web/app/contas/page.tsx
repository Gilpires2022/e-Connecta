'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Shell } from '../lib/shell';

type Provider = 'google' | 'microsoft' | 'imap';

interface Account {
  id: string;
  provider: Provider;
  address: string;
  displayName: string | null;
  status: 'connected' | 'error';
  lastError: string | null;
  lastCheckedAt: string | null;
  imapHost: string | null;
}

interface Preset {
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: 'ssl-tls' | 'starttls';
}

interface AccountsResponse {
  accounts: Account[];
  providers: { google: boolean; microsoft: boolean; imapPresets: Record<string, Preset> };
}

/**
 * As contas que o Gilberto quer gerir (confirmado a 2026-11-16; a Biosphere ficou de fora).
 * Fornecedores confirmados pelos registos MX: Hotmail = Outlook.com, IPBeja = Microsoft 365,
 * Gmail = Google, Grupo Lampreia = alojamento cPanel (IMAP/SMTP).
 */
const EXPECTED: { address: string; provider: Provider; label: string; note?: string }[] = [
  { address: 'gilpires@hotmail.com', provider: 'microsoft', label: 'Hotmail' },
  {
    address: '27817@stu.ipbeja.pt',
    provider: 'microsoft',
    label: 'IPBeja',
    // O IPBeja exige aprovação de administrador; por agora o e-mail é reencaminhado (2026-11-16).
    note: 'Reencaminhado para o Hotmail (aguarda aprovação do IPBeja para ligação direta)',
  },
  { address: 'gil.tangara@gmail.com', provider: 'google', label: 'Gmail' },
  { address: 'gilberto.pires@grupolampreia.com', provider: 'imap', label: 'Grupo Lampreia' },
];

const PROVIDER_LABEL: Record<Provider, string> = {
  google: 'Google',
  microsoft: 'Microsoft',
  imap: 'IMAP/SMTP',
};

export default function ContasPage() {
  return <Shell>{() => <Contas />}</Shell>;
}

function Contas() {
  const [data, setData] = useState<AccountsResponse | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [imapFor, setImapFor] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<AccountsResponse>('/accounts'));
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    }
  }, []);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const ok = q.get('ligada');
    const erro = q.get('erro');
    if (ok) setNotice({ kind: 'ok', text: `A conta ${ok} ficou ligada.` });
    if (erro) setNotice({ kind: 'error', text: erro });
    if (ok || erro) window.history.replaceState(null, '', '/contas');
    void load();
  }, [load]);

  async function test(id: string) {
    setBusyId(id);
    try {
      const { account } = await api<{ account: Account }>(`/accounts/${id}/test`, {});
      setNotice(
        account.status === 'connected'
          ? { kind: 'ok', text: `${account.address}: ligação a funcionar.` }
          : { kind: 'error', text: `${account.address}: ${account.lastError}` },
      );
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function remove(a: Account) {
    if (
      !window.confirm(
        `Desligar ${a.address} do e-Connecta? (A conta de e-mail em si não é apagada.)`,
      )
    )
      return;
    await api(`/accounts/${a.id}`, undefined, 'DELETE').catch((e) =>
      setNotice({ kind: 'error', text: (e as Error).message }),
    );
    await load();
  }

  if (!data) return <p>A carregar contas…</p>;
  const byAddress = new Map(data.accounts.map((a) => [a.address, a]));
  const extra = data.accounts.filter((a) => !EXPECTED.some((e) => e.address === a.address));

  return (
    <>
      <h1>Contas de e-mail</h1>
      <p className="lead">
        Ligue aqui as suas contas. As palavras-passe e autorizações ficam cifradas no seu
        computador.
      </p>
      {notice && <div className={notice.kind === 'ok' ? 'success' : 'error'}>{notice.text}</div>}

      <div className="accounts">
        {EXPECTED.map((e) => {
          const a = byAddress.get(e.address);
          return (
            <div key={e.address} className="account">
              <div className="account-main">
                <span className={`dot ${a ? (a.status === 'connected' ? 'ok' : 'bad') : 'off'}`} />
                <div>
                  <strong>{e.label}</strong>
                  <div className="muted">{e.address}</div>
                  <div className="muted small">
                    {PROVIDER_LABEL[e.provider]}
                    {a
                      ? a.status === 'connected'
                        ? ' · Ligada'
                        : ' · Com erro'
                      : e.note
                        ? ` · ${e.note}`
                        : ' · Por ligar'}
                  </div>
                  {a?.lastError && <div className="error small">{a.lastError}</div>}
                </div>
              </div>
              <div className="account-actions">
                {a ? (
                  <>
                    {a.status === 'error' && a.provider !== 'imap' && (
                      // Autorização expirada (Google/Microsoft): volta a pedir autorização, sem perder nada.
                      <a className="small-primary" href={`/api/accounts/connect/${a.provider}`}>
                        Ligar de novo
                      </a>
                    )}
                    <button
                      className="secondary"
                      disabled={busyId === a.id}
                      onClick={() => test(a.id)}
                    >
                      {busyId === a.id ? 'A testar…' : 'Testar'}
                    </button>
                    <button className="secondary" onClick={() => remove(a)}>
                      Desligar
                    </button>
                  </>
                ) : (
                  <ConnectButton
                    provider={e.provider}
                    configured={e.provider === 'imap' || data.providers[e.provider]}
                    onImap={() => setImapFor(e.address)}
                  />
                )}
              </div>
              {imapFor === e.address && !a && (
                <ImapForm
                  address={e.address}
                  preset={data.providers.imapPresets[e.address.split('@')[1] ?? '']}
                  onCancel={() => setImapFor(null)}
                  onDone={async (addr) => {
                    setImapFor(null);
                    setNotice({ kind: 'ok', text: `A conta ${addr} ficou ligada.` });
                    await load();
                  }}
                />
              )}
            </div>
          );
        })}
        {extra.map((a) => (
          <div key={a.id} className="account">
            <div className="account-main">
              <span className={`dot ${a.status === 'connected' ? 'ok' : 'bad'}`} />
              <div>
                <strong>{a.displayName ?? 'Outra conta'}</strong>
                <div className="muted">{a.address}</div>
                <div className="muted small">{PROVIDER_LABEL[a.provider]}</div>
                {a.lastError && <div className="error small">{a.lastError}</div>}
              </div>
            </div>
            <div className="account-actions">
              <button className="secondary" onClick={() => test(a.id)}>
                Testar
              </button>
              <button className="secondary" onClick={() => remove(a)}>
                Desligar
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function ConnectButton({
  provider,
  configured,
  onImap,
}: {
  provider: Provider;
  configured: boolean;
  onImap: () => void;
}) {
  if (provider === 'imap') {
    return (
      <button className="small-primary" onClick={onImap}>
        Ligar
      </button>
    );
  }
  if (!configured) {
    return <span className="muted small">Falta configurar no .env</span>;
  }
  // Navegação normal (não fetch): o browser segue para a página de autorização.
  return (
    <a className="small-primary" href={`/api/accounts/connect/${provider}`}>
      Ligar
    </a>
  );
}

function ImapForm({
  address,
  preset,
  onCancel,
  onDone,
}: {
  address: string;
  preset?: Preset;
  onCancel: () => void;
  onDone: (address: string) => void;
}) {
  const [password, setPassword] = useState('');
  const [imapHost, setImapHost] = useState(preset?.imapHost ?? '');
  const [smtpHost, setSmtpHost] = useState(preset?.smtpHost ?? '');
  const [smtpPort, setSmtpPort] = useState(String(preset?.smtpPort ?? 465));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api('/accounts/imap', {
        address,
        password,
        imapHost,
        imapPort: 993,
        smtpHost,
        smtpPort: Number(smtpPort),
        smtpSecurity: smtpPort === '587' ? 'starttls' : 'ssl-tls',
      });
      setPassword('');
      onDone(address);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="imap-form" onSubmit={submit}>
      <label htmlFor="imap-pass">Palavra-passe de {address}</label>
      <input
        id="imap-pass"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
        autoComplete="off"
        autoFocus
      />
      <details>
        <summary className="muted small">Servidores (já preenchidos)</summary>
        <label htmlFor="imap-host">Servidor IMAP (porta 993, SSL/TLS)</label>
        <input
          id="imap-host"
          value={imapHost}
          onChange={(e) => setImapHost(e.target.value)}
          required
        />
        <label htmlFor="smtp-host">Servidor SMTP</label>
        <input
          id="smtp-host"
          value={smtpHost}
          onChange={(e) => setSmtpHost(e.target.value)}
          required
        />
        <label htmlFor="smtp-port">Porta SMTP</label>
        <select id="smtp-port" value={smtpPort} onChange={(e) => setSmtpPort(e.target.value)}>
          <option value="465">465 (SSL/TLS)</option>
          <option value="587">587 (STARTTLS)</option>
        </select>
      </details>
      {error && <div className="error">{error}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" disabled={busy}>
          {busy ? 'A testar a ligação…' : 'Testar e ligar'}
        </button>
        <button type="button" className="secondary" style={{ marginTop: 22 }} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
