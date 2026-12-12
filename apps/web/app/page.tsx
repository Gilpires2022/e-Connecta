'use client';

import { MODULES } from '@connecta/shared';
import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api, User } from './lib/api';
import { Brand } from './lib/shell';

type Screen = 'loading' | 'offline' | 'setup' | 'login' | 'home';

export default function Page() {
  const [screen, setScreen] = useState<Screen>('loading');
  const [user, setUser] = useState<User | null>(null);

  const refresh = useCallback(async () => {
    try {
      const s = await api<{ needsSetup: boolean; user: User | null }>('/auth/status');
      // Se vinha de outra página (ex.: a caixa de entrada), volta para lá.
      const voltar = new URLSearchParams(window.location.search).get('voltar');
      if (s.user && voltar && voltar.startsWith('/') && !voltar.startsWith('//')) {
        window.location.replace(voltar);
        return;
      }
      setUser(s.user);
      setScreen(s.needsSetup ? 'setup' : s.user ? 'home' : 'login');
    } catch {
      setScreen('offline');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Enquanto o servidor não responde (por exemplo, a arrancar), tenta de novo a cada 3 segundos.
  useEffect(() => {
    if (screen !== 'offline') return;
    const t = setInterval(() => void refresh(), 3000);
    return () => clearInterval(t);
  }, [screen, refresh]);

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
        <h1>A ligar ao e-Connecta…</h1>
        <p className="lead">
          O servidor do e-Connecta ainda não está a responder. Se acabou de o abrir, espere uns
          segundos: esta página tenta de novo sozinha e abre a caixa de entrada quando estiver
          pronto.
        </p>
        <p className="lead small">
          Se demorar mais de 2 minutos, faça duplo clique no atalho <strong>e-Connecta</strong> do
          Ambiente de Trabalho e não feche a janela preta que aparece.
        </p>
        <button onClick={onRetry}>Tentar agora</button>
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
      await api(
        isSetup ? '/auth/setup' : '/auth/login',
        isSetup ? { name, email, password } : { email, password },
      );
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
            ? 'Primeira vez aqui. Escolha o e-mail e a palavra-passe com que vai entrar no e-Connecta.'
            : 'Bem-vindo de volta.'}
        </p>
        {isSetup && (
          <>
            <label htmlFor="name">Nome</label>
            <input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoComplete="name"
            />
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
          <Link href="/caixa" className="navlink">
            Caixa de entrada
          </Link>
          <Link href="/contas" className="navlink">
            Contas
          </Link>
          <span className="who">{user.email}</span>
          <button className="secondary" onClick={logout}>
            Sair
          </button>
        </div>
      </header>
      <main className="home">
        <h1>Olá, {user.name.split(' ')[0]}!</h1>
        <p className="lead">Tudo ligado. Tudo em fluxo.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link href="/caixa" className="small-primary">
            Abrir caixa de entrada
          </Link>
          <Link href="/contas" className="secondary-link">
            Gerir contas
          </Link>
        </div>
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
