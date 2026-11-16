'use client';

import { MODULES } from '@connecta/shared';
import { FormEvent, useCallback, useEffect, useState } from 'react';

interface User {
  id: string;
  email: string;
  name: string;
}

type Screen = 'loading' | 'offline' | 'setup' | 'login' | 'home';

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = typeof data?.message === 'string' ? data.message : 'Algo correu mal. Tente de novo.';
    throw new Error(msg);
  }
  return data as T;
}

function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark" aria-hidden />
      <span className="brand-name">Connecta</span>
    </div>
  );
}

export default function Page() {
  const [screen, setScreen] = useState<Screen>('loading');
  const [user, setUser] = useState<User | null>(null);

  const refresh = useCallback(async () => {
    try {
      const s = await api<{ needsSetup: boolean; user: User | null }>('/auth/status');
      setUser(s.user);
      setScreen(s.needsSetup ? 'setup' : s.user ? 'home' : 'login');
    } catch {
      setScreen('offline');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (screen === 'loading') return <div className="center">A carregar…</div>;
  if (screen === 'offline') return <Offline onRetry={refresh} />;
  if (screen === 'setup') return <AuthForm mode="setup" onDone={refresh} />;
  if (screen === 'login') return <AuthForm mode="login" onDone={refresh} />;
  return <Home user={user!} onLogout={refresh} />;
}

function Offline({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="center">
      <div className="card">
        <Brand />
        <h1>Sem ligação ao servidor</h1>
        <p className="lead">
          O site abriu, mas a API do Connecta não está a responder. Confirme que a janela do
          terminal com <code>pnpm dev</code> continua aberta e que o Docker Desktop está ligado.
        </p>
        <button onClick={onRetry}>Tentar de novo</button>
      </div>
    </div>
  );
}

function AuthForm({ mode, onDone }: { mode: 'setup' | 'login'; onDone: () => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isSetup = mode === 'setup';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (isSetup && password !== confirm) {
      setError('As duas palavras-passe não são iguais.');
      return;
    }
    setBusy(true);
    try {
      await api(isSetup ? '/auth/setup' : '/auth/login', isSetup ? { name, email, password } : { email, password });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center">
      <form className="card" onSubmit={submit}>
        <Brand />
        <h1>{isSetup ? 'Criar a sua conta' : 'Entrar'}</h1>
        <p className="lead">
          {isSetup
            ? 'Primeira vez aqui. Escolha o e-mail e a palavra-passe com que vai entrar no Connecta.'
            : 'Bem-vindo de volta.'}
        </p>
        {isSetup && (
          <>
            <label htmlFor="name">Nome</label>
            <input id="name" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
          </>
        )}
        <label htmlFor="email">E-mail</label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="username"
        />
        <label htmlFor="password">Palavra-passe</label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={isSetup ? 10 : undefined}
          autoComplete={isSetup ? 'new-password' : 'current-password'}
        />
        {isSetup && (
          <>
            <div className="hint">Pelo menos 10 caracteres.</div>
            <label htmlFor="confirm">Repetir palavra-passe</label>
            <input
              id="confirm"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              autoComplete="new-password"
            />
          </>
        )}
        {error && <div className="error">{error}</div>}
        <button type="submit" disabled={busy}>
          {busy ? 'Um momento…' : isSetup ? 'Criar conta e entrar' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}

function Home({ user, onLogout }: { user: User; onLogout: () => void }) {
  async function logout() {
    await api('/auth/logout', {}).catch(() => undefined);
    onLogout();
  }
  return (
    <>
      <header className="topbar">
        <Brand />
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span style={{ color: 'var(--muted)', fontSize: 14 }}>{user.email}</span>
          <button className="secondary" onClick={logout}>
            Sair
          </button>
        </div>
      </header>
      <main className="home">
        <h1>Olá, {user.name.split(' ')[0]}!</h1>
        <p className="lead">A sua conta está pronta. O próximo passo é ligar as contas de e-mail.</p>
        <div className="modules">
          {MODULES.map((m) => (
            <div key={m.id} className="module">
              <strong>{m.label}</strong>
              Em breve
            </div>
          ))}
        </div>
      </main>
    </>
  );
}
