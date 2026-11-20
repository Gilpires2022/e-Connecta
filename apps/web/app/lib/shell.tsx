'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ReactNode, useEffect, useState } from 'react';
import { api, User } from './api';

export function Brand() {
  return (
    <Link href="/" className="brand" style={{ color: 'inherit', textDecoration: 'none' }}>
      <div className="brand-mark" aria-hidden />
      <span className="brand-name">Connecta</span>
    </Link>
  );
}

/** Endereço da página inicial que, depois de entrar ou de o servidor voltar, regressa a esta página. */
function voltar() {
  return `/?voltar=${encodeURIComponent(window.location.pathname)}`;
}

/** Moldura das páginas internas: confirma a sessão e mostra a barra de topo. */
export function Shell({ children, wide }: { children: (user: User) => ReactNode; wide?: boolean }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    api<{ user: User | null }>('/auth/status')
      .then((s) => (s.user ? setUser(s.user) : router.replace(voltar())))
      .catch(() => router.replace(voltar()));
  }, [router]);

  async function logout() {
    await api('/auth/logout', {}).catch(() => undefined);
    router.replace('/');
  }

  if (!user) return <div className="center">A carregar…</div>;
  return (
    <>
      <header className="topbar">
        <Brand />
        <nav style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <Link href="/caixa" className="navlink">
            Caixa de entrada
          </Link>
          <Link href="/assinaturas" className="navlink">
            Assinaturas
          </Link>
          <Link href="/contas" className="navlink">
            Contas
          </Link>
          <span className="who">{user.email}</span>
          <button className="secondary" onClick={logout}>
            Sair
          </button>
        </nav>
      </header>
      <main className={wide ? 'wide' : 'home'}>{children(user)}</main>
    </>
  );
}
