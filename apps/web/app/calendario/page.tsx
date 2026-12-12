'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { Shell } from '../lib/shell';

interface Item {
  id: string;
  kind: 'event' | 'task';
  title: string;
  notes: string | null;
  location: string | null;
  start: string;
  end: string | null;
  allDay: boolean;
  done: boolean;
  priority: number;
  reminderMinutes: number | null;
  emailMessageId: string | null;
  emailSubject: string | null;
  externalAccountId?: string | null;
  /** Compromisso que vem do calendário de uma conta (Outlook/Google): só leitura no e-Connecta. */
  source?: { address: string; provider: string; webLink: string | null };
}

interface ExternalEvent {
  id: string;
  title: string;
  start: string;
  end: string | null;
  allDay: boolean;
  location: string | null;
  notes: string | null;
  webLink: string | null;
  accountAddress: string;
  provider: string;
}

interface CalWarning {
  accountId: string;
  address: string;
  provider: string;
  message: string;
  needsReconnect: boolean;
}

interface CalAccount {
  id: string;
  address: string;
  provider: string;
}

const CAL_LABEL: Record<string, string> = {
  'gilpires@hotmail.com': 'Outlook / Hotmail',
  'gil.tangara@gmail.com': 'Google (Gmail)',
};

function readSyncPref(): string {
  try {
    return localStorage.getItem('connecta.cal.syncTo') ?? '';
  } catch {
    return '';
  }
}

type View = 'mes' | 'semana' | 'agenda';

const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const PRIORITY = ['Sem prioridade', 'Baixa', 'Normal', 'Alta', 'Urgente'];
const REMINDERS: { label: string; value: number | null }[] = [
  { label: 'Sem lembrete', value: null },
  { label: 'Na hora', value: 0 },
  { label: '5 minutos antes', value: 5 },
  { label: '15 minutos antes', value: 15 },
  { label: '30 minutos antes', value: 30 },
  { label: '1 hora antes', value: 60 },
  { label: '1 dia antes', value: 1440 },
];

// ---------- datas (sempre na hora local do PC) ----------
function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
/** Segunda-feira da semana de d. */
function startOfWeek(d: Date) {
  const x = startOfDay(d);
  return addDays(x, -((x.getDay() + 6) % 7));
}
function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}
function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function hm(d: Date) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function range(view: View, cursor: Date): [Date, Date] {
  if (view === 'semana') {
    const s = startOfWeek(cursor);
    return [s, addDays(s, 7)];
  }
  if (view === 'agenda') {
    const s = startOfDay(cursor);
    return [s, addDays(s, 31)];
  }
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const s = startOfWeek(first);
  return [s, addDays(s, 42)];
}
function title(view: View, cursor: Date) {
  if (view === 'mes') return cursor.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
  if (view === 'semana') {
    const [s, e] = range(view, cursor);
    const last = addDays(e, -1);
    return `${s.getDate()} ${s.toLocaleDateString('pt-PT', { month: 'short' })} – ${last.getDate()} ${last.toLocaleDateString('pt-PT', { month: 'short', year: 'numeric' })}`;
  }
  return `Próximos 30 dias a partir de ${cursor.toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' })}`;
}

export default function CalendarioPage() {
  return <Shell wide>{() => <Calendario />}</Shell>;
}

interface Draft {
  id?: string;
  kind: 'event' | 'task';
  title: string;
  date: string;
  allDay: boolean;
  startTime: string;
  endTime: string;
  location: string;
  priority: number;
  reminderMinutes: number | null;
  notes: string;
  done: boolean;
  emailMessageId?: string | null;
  emailSubject?: string | null;
  /** Conta onde guardar também o compromisso ('' = só no e-Connecta). */
  syncTo: string;
}

function draftFor(day: Date, extra?: Partial<Draft>): Draft {
  const now = new Date();
  const h = sameDay(day, now) ? Math.min(now.getHours() + 1, 22) : 9;
  return {
    kind: 'event',
    title: '',
    date: ymd(day),
    allDay: false,
    startTime: `${String(h).padStart(2, '0')}:00`,
    endTime: `${String(h + 1).padStart(2, '0')}:00`,
    location: '',
    priority: 0,
    reminderMinutes: 15,
    notes: '',
    done: false,
    syncTo: readSyncPref(),
    ...extra,
  };
}

function draftFromItem(it: Item): Draft {
  const s = new Date(it.start);
  const e = it.end ? new Date(it.end) : null;
  return {
    id: it.id,
    kind: it.kind,
    title: it.title,
    date: ymd(s),
    allDay: it.allDay,
    startTime: hm(s),
    endTime: e ? hm(e) : hm(new Date(s.getTime() + 3600_000)),
    location: it.location ?? '',
    priority: it.priority,
    reminderMinutes: it.reminderMinutes,
    notes: it.notes ?? '',
    done: it.done,
    emailMessageId: it.emailMessageId,
    emailSubject: it.emailSubject,
    syncTo: it.externalAccountId ?? '',
  };
}

function Calendario() {
  const [view, setView] = useState<View>('mes');
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [items, setItems] = useState<Item[]>([]);
  const [overdue, setOverdue] = useState<Item[]>([]);
  const [warnings, setWarnings] = useState<CalWarning[]>([]);
  const [calAccounts, setCalAccounts] = useState<CalAccount[]>([]);
  const [ext, setExt] = useState<Item | null>(null);

  useEffect(() => {
    api<{ accounts: CalAccount[] }>('/accounts')
      .then((r) =>
        setCalAccounts(
          r.accounts.filter((a) => a.provider === 'google' || a.provider === 'microsoft'),
        ),
      )
      .catch(() => undefined);
  }, []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [from, to] = useMemo(() => range(view, cursor), [view, cursor]);

  const load = useCallback(async () => {
    try {
      const r = await api<{
        items: Item[];
        overdue: Item[];
        external: ExternalEvent[];
        warnings: CalWarning[];
      }>(
        `/calendar?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`,
      );
      const external: Item[] = (r.external ?? []).map((e) => ({
        id: e.id,
        kind: 'event',
        title: e.title,
        notes: e.notes,
        location: e.location,
        start: e.start,
        end: e.end,
        allDay: e.allDay,
        done: false,
        priority: 0,
        reminderMinutes: null,
        emailMessageId: null,
        emailSubject: null,
        source: { address: e.accountAddress, provider: e.provider, webLink: e.webLink },
      }));
      setItems([...r.items, ...external]);
      setOverdue(r.overdue);
      setWarnings(r.warnings ?? []);
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message });
    }
  }, [from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  // Vindo de um e-mail ("📅 Agendar"): abre logo um item novo já preenchido.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('novo') === '1') {
      setDraft(
        draftFor(addDays(startOfDay(new Date()), 1), {
          title: q.get('titulo') ?? '',
          kind: q.get('tipo') === 'task' ? 'task' : 'event',
          emailMessageId: q.get('email'),
          emailSubject: q.get('titulo'),
        }),
      );
      window.history.replaceState(null, '', '/calendario');
    }
  }, []);

  function toast(text: string, ok = true) {
    setNotice({ ok, text });
    setTimeout(() => setNotice((n) => (n?.text === text ? null : n)), 4000);
  }

  function move(dir: -1 | 1) {
    if (view === 'mes') setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1));
    else if (view === 'semana') setCursor(addDays(cursor, 7 * dir));
    else setCursor(addDays(cursor, 30 * dir));
  }

  async function toggleDone(it: Item) {
    setItems((l) => l.map((x) => (x.id === it.id ? { ...x, done: !x.done } : x)));
    await api(`/calendar/${it.id}`, { done: !it.done }, 'PUT').catch((e) =>
      toast((e as Error).message, false),
    );
    toast(it.done ? 'Tarefa reaberta.' : 'Tarefa concluída. ✓');
    void load();
  }

  const byDay = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const it of items) {
      const k = ymd(new Date(it.start));
      m.set(k, [...(m.get(k) ?? []), it]);
    }
    return m;
  }, [items]);

  const today = startOfDay(new Date());

  return (
    <div className="cal">
      {notice && (
        <div className={`toast ${notice.ok ? '' : 'toast-error'}`} onClick={() => setNotice(null)}>
          {notice.text}
        </div>
      )}
      <div className="cal-head">
        <div className="cal-nav">
          <button
            className="btn btn-reply"
            onClick={() => setDraft(draftFor(cursor > today ? cursor : today))}
          >
            ＋ Novo
          </button>
          <button className="btn btn-back" onClick={() => setCursor(today)}>
            Hoje
          </button>
          <button className="btn btn-back" aria-label="Anterior" onClick={() => move(-1)}>
            ‹
          </button>
          <button className="btn btn-back" aria-label="Seguinte" onClick={() => move(1)}>
            ›
          </button>
          <h1 className="cal-title">{title(view, cursor)}</h1>
        </div>
        <div className="cal-views">
          {(['mes', 'semana', 'agenda'] as View[]).map((v) => (
            <button
              key={v}
              className={`chip ${view === v ? 'active' : ''}`}
              onClick={() => setView(v)}
            >
              {v === 'mes' ? 'Mês' : v === 'semana' ? 'Semana' : 'Lista'}
            </button>
          ))}
        </div>
      </div>

      {warnings.map((w) => (
        <div key={w.accountId} className="cal-warning">
          <span>
            📅 <strong>{CAL_LABEL[w.address] ?? w.address}:</strong> {w.message}
          </span>
          {w.needsReconnect && (
            <a className="btn btn-reply" href={`/api/accounts/connect/${w.provider}`}>
              Ligar de novo
            </a>
          )}
        </div>
      ))}

      {overdue.length > 0 && (
        <div className="cal-overdue">
          <strong>⚠ Tarefas atrasadas:</strong>
          {overdue.map((it) => (
            <span key={it.id} className="cal-overdue-item">
              <input
                type="checkbox"
                checked={it.done}
                onChange={() => toggleDone(it)}
                aria-label="Concluída"
              />
              <button className="linklike" onClick={() => setDraft(draftFromItem(it))}>
                {it.title}
              </button>
              <span className="muted small">
                ({new Date(it.start).toLocaleDateString('pt-PT')})
              </span>
            </span>
          ))}
        </div>
      )}

      {view === 'mes' && (
        <div className="cal-month">
          {WEEKDAYS.map((w) => (
            <div key={w} className="cal-wd">
              {w}
            </div>
          ))}
          {Array.from({ length: 42 }, (_, i) => addDays(from, i)).map((d) => {
            const list = byDay.get(ymd(d)) ?? [];
            const other = d.getMonth() !== cursor.getMonth();
            return (
              <div
                key={ymd(d)}
                className={`cal-cell ${other ? 'other' : ''} ${sameDay(d, today) ? 'today' : ''}`}
                onClick={() => setDraft(draftFor(d))}
              >
                <div className="cal-daynum">{d.getDate()}</div>
                {list.slice(0, 3).map((it) => (
                  <ItemChip
                    key={it.id}
                    it={it}
                    onOpen={() => (it.source ? setExt(it) : setDraft(draftFromItem(it)))}
                    onToggle={() => toggleDone(it)}
                  />
                ))}
                {list.length > 3 && (
                  <button
                    className="cal-more"
                    onClick={(e) => {
                      e.stopPropagation();
                      setView('semana');
                      setCursor(d);
                    }}
                  >
                    + {list.length - 3} mais
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {view === 'semana' && (
        <div className="cal-week">
          {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d, i) => {
            const list = byDay.get(ymd(d)) ?? [];
            return (
              <div key={ymd(d)} className={`cal-wcol ${sameDay(d, today) ? 'today' : ''}`}>
                <div className="cal-wcol-head">
                  {WEEKDAYS[i]} <strong>{d.getDate()}</strong>
                </div>
                {list.map((it) => (
                  <ItemChip
                    key={it.id}
                    it={it}
                    big
                    onOpen={() => (it.source ? setExt(it) : setDraft(draftFromItem(it)))}
                    onToggle={() => toggleDone(it)}
                  />
                ))}
                <button className="cal-add" onClick={() => setDraft(draftFor(d))}>
                  ＋
                </button>
              </div>
            );
          })}
        </div>
      )}

      {view === 'agenda' && (
        <div className="cal-agenda">
          {items.length === 0 && <p className="muted pad">Nada agendado nestes 30 dias.</p>}
          {Array.from({ length: 31 }, (_, i) => addDays(from, i))
            .filter((d) => byDay.has(ymd(d)))
            .map((d) => (
              <div key={ymd(d)} className="cal-agenda-day">
                <div className="cal-agenda-date">
                  {d.toLocaleDateString('pt-PT', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                  })}
                  {sameDay(d, today) && (
                    <span className="count" style={{ marginLeft: 8 }}>
                      Hoje
                    </span>
                  )}
                </div>
                {(byDay.get(ymd(d)) ?? []).map((it) => (
                  <ItemChip
                    key={it.id}
                    it={it}
                    big
                    onOpen={() => (it.source ? setExt(it) : setDraft(draftFromItem(it)))}
                    onToggle={() => toggleDone(it)}
                  />
                ))}
              </div>
            ))}
        </div>
      )}

      {ext && <ExternalModal it={ext} onClose={() => setExt(null)} />}
      {draft && (
        <ItemModal
          draft={draft}
          onClose={() => setDraft(null)}
          accounts={calAccounts}
          onSaved={(msg) => {
            setDraft(null);
            toast(msg);
            void load();
          }}
          onError={(msg) => toast(msg, false)}
        />
      )}
    </div>
  );
}

function ItemChip({
  it,
  big,
  onOpen,
  onToggle,
}: {
  it: Item;
  big?: boolean;
  onOpen: () => void;
  onToggle: () => void;
}) {
  const s = new Date(it.start);
  return (
    <div
      className={`cal-chip ${it.kind} ${it.done ? 'done' : ''} ${it.priority >= 3 ? 'prio' : ''} ${big ? 'big' : ''} ${it.source ? `ext ext-${it.source.provider}` : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      title={it.title}
    >
      {it.kind === 'task' && (
        <input
          type="checkbox"
          checked={it.done}
          onClick={(e) => e.stopPropagation()}
          onChange={onToggle}
          aria-label="Concluída"
        />
      )}
      {!it.allDay && <span className="cal-time">{hm(s)}</span>}
      <span className="cal-chip-title">
        {it.kind === 'event' ? '📅 ' : ''}
        {it.title}
      </span>
      {big && it.location && <span className="muted small"> · 📍 {it.location}</span>}
      {big && it.emailMessageId && <span className="muted small"> · ✉ e-mail</span>}
      {big && it.source && (
        <span className="muted small"> · {CAL_LABEL[it.source.address] ?? it.source.address}</span>
      )}
      {it.externalAccountId && <span title="Também guardado no calendário da conta"> ⇄</span>}
    </div>
  );
}

function ItemModal({
  draft,
  accounts,
  onClose,
  onSaved,
  onError,
}: {
  draft: Draft;
  accounts: CalAccount[];
  onClose: () => void;
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [d, setD] = useState<Draft>(draft);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const isTask = d.kind === 'task';

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const start = d.allDay ? new Date(`${d.date}T00:00`) : new Date(`${d.date}T${d.startTime}`);
      const end = isTask || d.allDay ? null : new Date(`${d.date}T${d.endTime}`);
      const body = {
        kind: d.kind,
        title: d.title,
        start: start.toISOString(),
        end: end ? end.toISOString() : null,
        allDay: d.allDay,
        location: isTask ? '' : d.location,
        priority: isTask ? d.priority : 0,
        reminderMinutes: d.reminderMinutes,
        notes: d.notes,
        done: d.done,
        emailMessageId: d.emailMessageId ?? undefined,
        syncTo: isTask ? null : d.syncTo || null,
      };
      if (!isTask) {
        try {
          localStorage.setItem('connecta.cal.syncTo', d.syncTo);
        } catch {
          // sem armazenamento local: não faz mal
        }
      }
      const saved = d.id
        ? await api<{ syncError?: string | null }>(`/calendar/${d.id}`, body, 'PUT')
        : await api<{ syncError?: string | null }>('/calendar', body);
      if (saved.syncError) onError(saved.syncError);
      // Para os lembretes aparecerem também como notificação do Windows.
      if (
        d.reminderMinutes !== null &&
        'Notification' in window &&
        Notification.permission === 'default'
      ) {
        void Notification.requestPermission();
      }
      onSaved(d.id ? 'Alterações guardadas.' : isTask ? 'Tarefa criada.' : 'Compromisso marcado.');
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!d.id || !window.confirm(`Apagar "${d.title}" do calendário?`)) return;
    try {
      await api(`/calendar/${d.id}`, undefined, 'DELETE');
      onSaved('Apagado do calendário.');
    } catch (err) {
      onError((err as Error).message);
    }
  }

  return (
    <div className="modal-back" onClick={onClose}>
      <form className="modal" onSubmit={save} onClick={(e) => e.stopPropagation()}>
        <div className="composer-head">
          <strong>
            {d.id ? 'Editar' : 'Novo'} {isTask ? 'tarefa' : 'compromisso'}
          </strong>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="btn btn-send" disabled={busy}>
              {busy ? 'A guardar…' : '✓ Guardar'}
            </button>
            <button type="button" className="btn btn-back" onClick={onClose}>
              ✕
            </button>
          </div>
        </div>

        <div className="cal-kind">
          <button
            type="button"
            className={`chip ${!isTask ? 'active' : ''}`}
            onClick={() => set('kind', 'event')}
          >
            📅 Compromisso
          </button>
          <button
            type="button"
            className={`chip ${isTask ? 'active' : ''}`}
            onClick={() => set('kind', 'task')}
          >
            ☑ Tarefa
          </button>
        </div>

        <label htmlFor="cal-title">Título</label>
        <input
          id="cal-title"
          value={d.title}
          onChange={(e) => set('title', e.target.value)}
          required
          autoFocus
        />

        <div className="cal-row">
          <div>
            <label htmlFor="cal-date">{isTask ? 'Prazo' : 'Data'}</label>
            <input
              id="cal-date"
              type="date"
              value={d.date}
              onChange={(e) => set('date', e.target.value)}
              required
            />
          </div>
          {!d.allDay && (
            <div>
              <label htmlFor="cal-start">{isTask ? 'Hora' : 'Início'}</label>
              <input
                id="cal-start"
                type="time"
                value={d.startTime}
                onChange={(e) => set('startTime', e.target.value)}
              />
            </div>
          )}
          {!d.allDay && !isTask && (
            <div>
              <label htmlFor="cal-end">Fim</label>
              <input
                id="cal-end"
                type="time"
                value={d.endTime}
                onChange={(e) => set('endTime', e.target.value)}
              />
            </div>
          )}
        </div>
        <label className="check" style={{ marginTop: 10 }}>
          <input
            type="checkbox"
            checked={d.allDay}
            onChange={(e) => set('allDay', e.target.checked)}
          />
          {isTask ? 'Sem hora (só o dia)' : 'Dia inteiro'}
        </label>

        {!isTask && accounts.length > 0 && (
          <>
            <label htmlFor="cal-sync">Guardar também no calendário de</label>
            <select id="cal-sync" value={d.syncTo} onChange={(e) => set('syncTo', e.target.value)}>
              <option value="">Só no e-Connecta</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {CAL_LABEL[a.address] ?? a.address}
                </option>
              ))}
            </select>
          </>
        )}

        {!isTask && (
          <>
            <label htmlFor="cal-loc">Local</label>
            <input
              id="cal-loc"
              value={d.location}
              onChange={(e) => set('location', e.target.value)}
              placeholder="(opcional)"
            />
          </>
        )}

        <div className="cal-row">
          {isTask && (
            <div>
              <label htmlFor="cal-prio">Prioridade</label>
              <select
                id="cal-prio"
                value={d.priority}
                onChange={(e) => set('priority', Number(e.target.value))}
              >
                {PRIORITY.map((p, i) => (
                  <option key={p} value={i}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="cal-rem">Lembrete</label>
            <select
              id="cal-rem"
              value={d.reminderMinutes === null ? '' : String(d.reminderMinutes)}
              onChange={(e) =>
                set('reminderMinutes', e.target.value === '' ? null : Number(e.target.value))
              }
            >
              {REMINDERS.map((r) => (
                <option key={r.label} value={r.value === null ? '' : String(r.value)}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label htmlFor="cal-notes">Notas</label>
        <textarea
          id="cal-notes"
          rows={3}
          value={d.notes}
          onChange={(e) => set('notes', e.target.value)}
        />

        {isTask && d.id && (
          <label className="check" style={{ marginTop: 10 }}>
            <input
              type="checkbox"
              checked={d.done}
              onChange={(e) => set('done', e.target.checked)}
            />
            Tarefa concluída
          </label>
        )}

        {d.emailMessageId && (
          <p className="muted small" style={{ marginTop: 10 }}>
            ✉ Ligado ao e-mail:{' '}
            <Link href={`/caixa?abrir=${d.emailMessageId}`}>
              {d.emailSubject || 'abrir e-mail'}
            </Link>
          </p>
        )}

        {d.id && (
          <div style={{ marginTop: 14 }}>
            <button type="button" className="btn btn-trash" onClick={remove}>
              🗑 Apagar
            </button>
          </div>
        )}
      </form>
    </div>
  );
}

/** Compromisso vindo do Outlook/Google: mostra os detalhes e um link para o abrir lá. */
function ExternalModal({ it, onClose }: { it: Item; onClose: () => void }) {
  const s = new Date(it.start);
  const e = it.end ? new Date(it.end) : null;
  const src = it.source!;
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(ev) => ev.stopPropagation()}>
        <div className="composer-head">
          <strong>📅 {it.title}</strong>
          <button type="button" className="btn btn-back" onClick={onClose}>
            ✕
          </button>
        </div>
        <p>
          {it.allDay
            ? s.toLocaleDateString('pt-PT', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })
            : `${s.toLocaleString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}${e ? ` – ${hm(e)}` : ''}`}
        </p>
        {it.location && <p>📍 {it.location}</p>}
        {it.notes && (
          <p className="muted" style={{ whiteSpace: 'pre-wrap' }}>
            {it.notes}
          </p>
        )}
        <p className="muted small">
          Vem do calendário {CAL_LABEL[src.address] ?? src.address}. Para o alterar, abra-o lá.
        </p>
        {src.webLink && (
          <a className="btn btn-reply" href={src.webLink} target="_blank" rel="noopener noreferrer">
            Abrir no {src.provider === 'google' ? 'Google Calendar' : 'Outlook'}
          </a>
        )}
      </div>
    </div>
  );
}
