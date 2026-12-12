'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ReactNode, useEffect, useState } from 'react';
import { api, User } from './api';

export function Brand() {
  return (
    <Link href="/" className="brand" style={{ color: 'inherit', textDecoration: 'none' }}>
      <div className="brand-mark" aria-hidden />
      <span className="brand-name">e-Connecta</span>
    </Link>
  );
}

/** Endereço da página inicial que, depois de entrar ou de o servidor voltar, regressa a esta página. */
function voltar() {
  return `/?voltar=${encodeURIComponent(window.location.pathname + window.location.search)}`;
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
          <Link href="/calendario" className="navlink">
            Calendário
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
      <Reminders />
    </>
  );
}

interface DueItem {
  id: string;
  kind: string;
  title: string;
  start: string;
  allDay: boolean;
  location: string | null;
}

const notified = new Set<string>();

/** Lembretes do calendário: verifica a cada minuto e mostra um aviso (e notificação do Windows, se autorizada). */
function Reminders() {
  const [due, setDue] = useState<DueItem[]>([]);

  useEffect(() => {
    let stop = false;
    async function check() {
      try {
        const items = await api<DueItem[]>('/calendar/reminders/due');
        if (stop) return;
        setDue(items);
        // Notificação do Windows só uma vez por lembrete (a caixa no ecrã fica até carregar em OK).
        const fresh = items.filter((it) => !notified.has(it.id));
        fresh.forEach((it) => notified.add(it.id));
        if ('Notification' in window && Notification.permission === 'granted') {
          for (const it of fresh) {
            const when = new Date(it.start);
            new Notification(`e-Connecta: ${it.title}`, {
              body: it.allDay
                ? when.toLocaleDateString('pt-PT')
                : when.toLocaleString('pt-PT', {
                    weekday: 'long',
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
            });
          }
        }
      } catch {
        // sem ligação: tenta no próximo minuto
      }
    }
    void check();
    const t = setInterval(() => void check(), 60_000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  if (!due.length) return null;
  return (
    <div className="reminders" role="alert">
      {due.map((it) => {
        const when = new Date(it.start);
        return (
          <div key={it.id} className="reminder">
            <div>
              <strong>
                ⏰ {it.kind === 'task' ? 'Tarefa' : 'Compromisso'}: {it.title}
              </strong>
              <div className="small">
                {it.allDay
                  ? when.toLocaleDateString('pt-PT', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                    })
                  : when.toLocaleString('pt-PT', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                {it.location ? ` · ${it.location}` : ''}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <Link href="/calendario" className="btn btn-reply">
                Ver
              </Link>
              <button
                className="btn btn-back"
                onClick={() => {
                  setDue((d) => d.filter((x) => x.id !== it.id));
                  void api(`/calendar/${it.id}/dismiss`, {}).catch(() => undefined);
                }}
              >
                OK
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
