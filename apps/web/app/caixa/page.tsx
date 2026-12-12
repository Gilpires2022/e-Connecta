'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { Shell } from '../lib/shell';
import { Attachment, Composer, ComposeMode, ComposePrefill, fmtSize } from '../lib/composer';
import { ImageViewer, looksLikeImage, ViewerImage } from '../lib/image-viewer';
import { ArchiveReader, EMPTY_FILTERS, Finder, type Found } from '../lib/finder';
import { QuotaAlerts } from '../lib/quota';
import { printMessage, wireLinks } from '../lib/message-tools';
import { AttachmentViewer } from '../lib/attachment-viewer';
import { copiedText, mailsAsUploads, MailUpload, setCopiedMails } from '../lib/copied-mails';

interface Address {
  name?: string;
  address: string;
}

interface Item {
  id: string;
  accountId: string;
  accountAddress: string;
  fromName: string | null;
  fromAddress: string | null;
  subject: string;
  snippet: string;
  receivedAt: string;
  isRead: boolean;
  isStarred: boolean;
  hasAttachments: boolean;
  folder: Folder;
  toFirst: string | null;
}

type Folder = 'inbox' | 'drafts' | 'sent' | 'archive' | 'junk' | 'trash';

const FOLDER_LABEL: Record<Folder, string> = {
  inbox: '📥 Caixa de entrada',
  drafts: '📝 Rascunhos',
  sent: '📤 Enviados',
  archive: '🗄 Arquivo',
  junk: '⚠️ Lixo eletrónico',
  trash: '🗑 Eliminados',
};

interface AccountInfo {
  id: string;
  address: string;
  provider: string;
  status: string;
  lastError: string | null;
  lastSyncAt: string | null;
  unread: number;
}

interface Full extends Item {
  attachments: Attachment[];
  to: Address[];
  cc: Address[];
  html: string;
}

const ACCOUNT_LABEL: Record<string, string> = {
  'gilpires@hotmail.com': 'Hotmail (+ IPBeja)',
  'gil.tangara@gmail.com': 'Gmail',
  'gilberto.pires@grupolampreia.com': 'Grupo Lampreia',
};

/** Cor discreta por conta, para se perceber de onde vem cada mensagem. */
const ACCOUNT_COLORS = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed', '#0891b2'];

function label(a: string) {
  return ACCOUNT_LABEL[a] ?? a;
}

function when(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  }
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString('pt-PT', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

function fmtAddr(a: Address) {
  return a.name ? `${a.name} <${a.address}>` : a.address;
}

export default function CaixaPage() {
  return <Shell wide>{() => <Caixa />}</Shell>;
}

function Caixa() {
  const [items, setItems] = useState<Item[]>([]);
  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const [account, setAccount] = useState<string>('');
  const [filter, setFilter] = useState<'all' | 'unread' | 'starred'>('all');
  const [folder, setFolder] = useState<Folder>('inbox');
  const [folderCounts, setFolderCounts] = useState<Record<string, number>>({});
  const [q, setQ] = useState('');
  /** Painel "Procurar mensagem" aberto (com o texto inicial). */
  const [finder, setFinder] = useState<{ q: string } | null>(null);
  /** Mensagem do arquivo do OneDrive aberta. */
  const [archiveSel, setArchiveSel] = useState<{ id: string; accountId: string | null } | null>(
    null,
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [composing, setComposing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  /** Mensagens assinaladas na lista (para reencaminhar como anexos ou copiar). */
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const lastChecked = useRef<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  /** Anexos já postos na mensagem nova (e-mails reencaminhados como anexos). */
  const [composeUploads, setComposeUploads] = useState<MailUpload[] | undefined>(undefined);
  const [composeKey, setComposeKey] = useState(0);

  const colors = useMemo(
    () => new Map(accounts.map((a, i) => [a.id, ACCOUNT_COLORS[i % ACCOUNT_COLORS.length]!])),
    [accounts],
  );

  const load = useCallback(async () => {
    const p = new URLSearchParams();
    p.set('folder', folder);
    if (account) p.set('account', account);
    if (filter === 'unread') p.set('unread', '1');
    if (filter === 'starred') p.set('starred', '1');
    try {
      const r = await api<{
        messages: Item[];
        accounts: AccountInfo[];
        folders: Record<string, number>;
      }>(`/mail/inbox?${p.toString()}`);
      setItems(r.messages);
      setAccounts(r.accounts);
      setFolderCounts(r.folders ?? {});
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoaded(true);
    }
  }, [folder, account, filter]);

  // Vindo do calendário ("abrir e-mail"): abre logo essa mensagem.
  useEffect(() => {
    const abrir = new URLSearchParams(window.location.search).get('abrir');
    if (abrir) {
      setSelected(abrir);
      window.history.replaceState(null, '', '/caixa');
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 60_000);
    return () => clearInterval(t);
  }, [load]);

  async function sync() {
    setSyncing(true);
    try {
      await api('/mail/sync', {});
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSyncing(false);
    }
  }

  function patch(id: string, change: Partial<Item> | null) {
    setItems((list) =>
      change === null
        ? list.filter((i) => i.id !== id)
        : list.map((i) => (i.id === id ? { ...i, ...change } : i)),
    );
  }

  /** Aviso curto no canto do ecrã (confirma que o botão funcionou). */
  function toast(msg: string, ok = true) {
    if (ok) {
      setNotice(msg);
      setTimeout(() => setNotice((n) => (n === msg ? null : n)), 4000);
    } else setError(msg);
  }

  /** Tira a mensagem da lista e, se estava aberta, abre logo a seguinte. */
  function removeAndAdvance(id: string) {
    setItems((list) => {
      const idx = list.findIndex((i) => i.id === id);
      const next = list[idx + 1] ?? list[idx - 1] ?? null;
      setSelected((sel) => (sel === id ? (next?.id ?? null) : sel));
      return list.filter((i) => i.id !== id);
    });
  }

  /** Ações rápidas diretamente na lista (sem abrir a mensagem). */
  async function rowAction(
    m: Item,
    action: 'trash' | 'restore' | 'star' | 'unstar' | 'read' | 'unread',
  ) {
    const removes = action === 'trash' || action === 'restore';
    if (removes) removeAndAdvance(m.id);
    else
      patch(
        m.id,
        action === 'star' || action === 'unstar'
          ? { isStarred: action === 'star' }
          : { isRead: action === 'read' },
      );
    try {
      await api(`/mail/messages/${m.id}/${action}`, {});
      const done: Record<string, string> = {
        trash: 'Movida para Eliminados.',
        restore: 'Devolvida à caixa de entrada.',
        star: 'Bandeira colocada.',
        unstar: 'Bandeira retirada.',
        read: 'Marcada como lida.',
        unread: 'Marcada como não lida.',
      };
      toast(done[action]!);
    } catch (e) {
      toast((e as Error).message, false);
    }
    void load();
  }

  function chooseFolder(f: Folder) {
    setFolder(f);
    setSelected(null);
    setArchiveSel(null);
    setComposing(false);
    setFinder(null);
  }

  function openFinder(text = '') {
    setFinder({ q: text });
    setComposing(false);
  }

  /** Abre uma mensagem encontrada: do e-Connecta ou do arquivo do OneDrive. */
  function openFound(m: Found) {
    setComposing(false);
    if (m.source === 'archive') {
      setSelected(null);
      setArchiveSel({ id: m.id, accountId: m.accountId });
    } else {
      setArchiveSel(null);
      setSelected(m.id);
    }
  }

  // Ao mudar de pasta, conta ou filtro, a seleção começa do zero.
  useEffect(() => {
    setChecked(new Set());
    lastChecked.current = null;
  }, [folder, account, filter]);

  /** Assinala/desassinala uma mensagem; com Shift, todas as do intervalo. */
  function toggleCheck(id: string, range: boolean) {
    setChecked((prev) => {
      const next = new Set(prev);
      const from = lastChecked.current ? items.findIndex((i) => i.id === lastChecked.current) : -1;
      const to = items.findIndex((i) => i.id === id);
      if (range && from >= 0 && to >= 0) {
        const [a, b] = from < to ? [from, to] : [to, from];
        for (const it of items.slice(a, b + 1)) next.add(it.id);
      } else if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    lastChecked.current = id;
  }

  const checkedItems = items.filter((i) => checked.has(i.id));

  function newMessage(uploads?: MailUpload[]) {
    setComposeUploads(uploads);
    setComposeKey((k) => k + 1);
    setComposing(true);
    setSelected(null);
    setArchiveSel(null);
    setFinder(null);
  }

  /** Abre uma mensagem nova com as mensagens assinaladas como anexos (.eml). */
  async function forwardAsAttachments() {
    if (!checkedItems.length) return;
    setBulkBusy(true);
    try {
      const uploads = await mailsAsUploads(checkedItems.map((i) => i.id));
      newMessage(uploads);
      setChecked(new Set());
    } catch (e) {
      toast((e as Error).message, false);
    } finally {
      setBulkBusy(false);
    }
  }

  /** Copia as mensagens assinaladas: depois cola-se numa mensagem nova (Ctrl+V) como anexos. */
  function copyChecked() {
    if (!checkedItems.length) return;
    const text = copiedText(
      checkedItems.map((m) => ({
        subject: m.subject,
        from: m.fromName || m.fromAddress || '',
        date: new Date(m.receivedAt).toLocaleString('pt-PT'),
      })),
    );
    setCopiedMails({ ids: checkedItems.map((i) => i.id), text });
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    const n = checkedItems.length;
    toast(
      `${n === 1 ? '1 e-mail copiado' : `${n} e-mails copiados`}. Numa mensagem nova (ou resposta), carregue em Ctrl+V ou no botão 📋 Colar.`,
    );
  }

  // Ctrl+C na lista (fora das caixas de texto) copia as mensagens assinaladas.
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!checked.size || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'c') return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.closest('input, textarea, select, [contenteditable="true"]') ||
          window.getSelection()?.toString())
      )
        return;
      e.preventDefault();
      copyChecked();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const totalUnread = accounts.reduce((n, a) => n + a.unread, 0);
  const broken = accounts.filter((a) => a.status === 'error');

  return (
    <div className="mail">
      {(notice || error) && (
        <div
          className={`toast ${error ? 'toast-error' : ''}`}
          role="status"
          onClick={() => setError(null)}
        >
          {error ?? notice}
        </div>
      )}
      <aside className="mail-side">
        <button className="small-primary" style={{ width: '100%' }} onClick={() => newMessage()}>
          ✎ Escrever
        </button>
        <QuotaAlerts />
        <button
          className={`finder-open ${finder ? 'on' : ''}`}
          onClick={() => openFinder(finder?.q ?? '')}
          title="Procurar em todas as pastas e no arquivo do OneDrive"
        >
          🔍 Procurar mensagem
        </button>
        <button
          className="secondary"
          style={{ width: '100%', marginTop: 8 }}
          onClick={sync}
          disabled={syncing}
        >
          {syncing ? 'A atualizar…' : '↻ Atualizar'}
        </button>
        <nav className="mail-accounts">
          {(Object.keys(FOLDER_LABEL) as Folder[]).map((f) => (
            <button
              key={f}
              className={`side-item ${folder === f ? 'active' : ''}`}
              onClick={() => chooseFolder(f)}
            >
              <span>{FOLDER_LABEL[f]}</span>
              {f !== 'sent' && (folderCounts[f] ?? 0) > 0 && (
                <span className="count">{folderCounts[f]}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="side-title muted small">Contas</div>
        <nav className="mail-accounts">
          <button
            className={`side-item ${account === '' ? 'active' : ''}`}
            onClick={() => {
              setAccount('');
              setFinder(null);
            }}
          >
            <span>Todas as contas</span>
            {totalUnread > 0 && <span className="count">{totalUnread}</span>}
          </button>
          {accounts.map((a) => (
            <button
              key={a.id}
              className={`side-item ${account === a.id ? 'active' : ''}`}
              onClick={() => {
                setAccount(a.id);
                setFinder(null);
              }}
              title={a.address}
            >
              <span>
                <span className="acc-dot" style={{ background: colors.get(a.id) }} />
                {label(a.address)}
                {a.status === 'error' && ' ⚠'}
              </span>
              {a.unread > 0 && <span className="count">{a.unread}</span>}
            </button>
          ))}
        </nav>
        <div className="mail-filters">
          {(['all', 'unread', 'starred'] as const).map((f) => (
            <button
              key={f}
              className={`chip ${filter === f ? 'active' : ''}`}
              onClick={() => setFilter(f)}
            >
              {f === 'all' ? 'Todas' : f === 'unread' ? 'Não lidas' : '🚩 Com bandeira'}
            </button>
          ))}
        </div>
      </aside>

      <section
        className={`mail-list ${selected || archiveSel ? 'has-selection' : ''} ${finder ? 'finding' : ''}`}
      >
        {finder ? (
          <Finder
            initial={{ ...EMPTY_FILTERS, q: finder.q }}
            accounts={accounts}
            colors={colors}
            accountLabel={label}
            selectedKey={
              archiveSel ? `archive:${archiveSel.id}` : selected ? `connecta:${selected}` : null
            }
            onOpen={openFound}
            onClose={() => {
              setFinder(null);
              setArchiveSel(null);
            }}
          />
        ) : (
          <>
            <form
              className="mail-search"
              onSubmit={(e) => {
                e.preventDefault();
                openFinder(q.trim());
                setQ('');
              }}
            >
              <div className="search-row">
                <input
                  placeholder="Procurar mensagem (texto, pessoa, assunto)…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
                <button type="submit" className="btn btn-reply" aria-label="Procurar">
                  🔍
                </button>
              </div>
            </form>

            {broken.map((a) => (
              <div key={a.id} className="error small">
                {label(a.address)}: {a.lastError}
                {a.provider !== 'imap' &&
                  /expired|revoked|invalid_grant|autoriza/i.test(a.lastError ?? '') && (
                    <>
                      {' '}
                      <a href={`/api/accounts/connect/${a.provider}`}>
                        <strong>Clique aqui para ligar de novo</strong>
                      </a>
                    </>
                  )}
              </div>
            ))}
            {checked.size > 0 && (
              <div className="bulk-bar">
                <label className="bulk-count">
                  <input
                    type="checkbox"
                    checked={checked.size === items.length}
                    onChange={(e) =>
                      setChecked(e.target.checked ? new Set(items.map((i) => i.id)) : new Set())
                    }
                    aria-label="Assinalar todas"
                  />
                  {checked.size === 1 ? '1 selecionada' : `${checked.size} selecionadas`}
                </label>
                <button
                  className="btn btn-forward"
                  disabled={bulkBusy}
                  title="Abre uma mensagem nova com estes e-mails como anexos"
                  onClick={() => void forwardAsAttachments()}
                >
                  {bulkBusy ? 'A preparar…' : '📎 Reencaminhar como anexos'}
                </button>
                <button
                  className="btn btn-archive"
                  title="Copiar (Ctrl+C); depois cole numa mensagem nova com Ctrl+V"
                  onClick={copyChecked}
                >
                  ⧉ Copiar
                </button>
                <button className="btn btn-back" onClick={() => setChecked(new Set())}>
                  ✕ Limpar
                </button>
              </div>
            )}
            {!loaded && <p className="muted pad">A carregar…</p>}
            {loaded && items.length === 0 && (
              <p className="muted pad">
                {accounts.length && !accounts.some((a) => a.lastSyncAt)
                  ? 'A primeira sincronização ainda está a decorrer. Clique em Atualizar daqui a pouco.'
                  : 'Nada por aqui.'}
              </p>
            )}
            <ul>
              {items.map((m) => (
                <li
                  key={m.id}
                  className={`mail-row ${m.isRead ? '' : 'unread'} ${selected === m.id ? 'selected' : ''} ${checked.has(m.id) ? 'checked' : ''}`}
                  onClick={(e) => {
                    // Ctrl+clique ou Shift+clique: assinala várias, sem abrir.
                    if (e.ctrlKey || e.metaKey || e.shiftKey) {
                      e.preventDefault();
                      toggleCheck(m.id, e.shiftKey);
                      return;
                    }
                    setSelected(m.id);
                    setComposing(false);
                  }}
                >
                  <span className="acc-bar" style={{ background: colors.get(m.accountId) }} />
                  <label
                    className="row-check"
                    title="Selecionar"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      checked={checked.has(m.id)}
                      onChange={(e) => toggleCheck(m.id, (e.nativeEvent as MouseEvent).shiftKey)}
                      aria-label={`Selecionar ${m.subject || 'mensagem'}`}
                    />
                  </label>
                  <div className="mail-row-main">
                    <div className="mail-row-top">
                      <span className="from">
                        {m.folder === 'sent' || m.folder === 'drafts'
                          ? `Para: ${m.toFirst ?? '—'}`
                          : m.fromName || m.fromAddress || '(sem remetente)'}
                      </span>
                      <span className="date">{when(m.receivedAt)}</span>
                    </div>
                    <div className="subject">
                      {m.isStarred && <span title="Com bandeira">🚩 </span>}
                      {m.hasAttachments && <span title="Tem anexos">📎 </span>}
                      {m.subject || '(sem assunto)'}
                    </div>
                    <div className="snippet">{m.snippet}</div>
                  </div>
                  <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      className={`row-btn ${m.isStarred ? 'on' : ''}`}
                      title={m.isStarred ? 'Tirar a bandeira' : 'Pôr bandeira vermelha'}
                      aria-label="Bandeira"
                      onClick={() => void rowAction(m, m.isStarred ? 'unstar' : 'star')}
                    >
                      {m.isStarred ? '🚩' : '⚐'}
                    </button>
                    <button
                      className="row-btn"
                      title={m.isRead ? 'Marcar como não lida' : 'Marcar como lida'}
                      aria-label={m.isRead ? 'Marcar como não lida' : 'Marcar como lida'}
                      onClick={() => void rowAction(m, m.isRead ? 'unread' : 'read')}
                    >
                      {m.isRead ? '✉' : '📖'}
                    </button>
                    {m.folder === 'junk' || m.folder === 'trash' ? (
                      <button
                        className="row-btn"
                        title="Devolver à caixa de entrada"
                        aria-label="Restaurar"
                        onClick={() => void rowAction(m, 'restore')}
                      >
                        ↩
                      </button>
                    ) : (
                      <button
                        className="row-btn row-trash"
                        title="Apagar (mover para Eliminados)"
                        aria-label={`Apagar ${m.subject}`}
                        onClick={() => void rowAction(m, 'trash')}
                      >
                        🗑
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className={`mail-reader ${selected || composing || archiveSel ? 'open' : ''}`}>
        {composing ? (
          <Composer
            key={composeKey}
            mode="new"
            initialUploads={composeUploads}
            onClose={(note) => {
              setComposing(false);
              setComposeUploads(undefined);
              if (note) {
                toast(note);
                void load();
              }
            }}
            onSent={(msg) => {
              setComposing(false);
              toast(msg);
            }}
          />
        ) : archiveSel ? (
          <ArchiveReader
            key={archiveSel.id}
            id={archiveSel.id}
            accountId={archiveSel.accountId}
            onBack={() => setArchiveSel(null)}
            toast={toast}
          />
        ) : selected ? (
          <Reader
            key={selected}
            id={selected}
            accountLabel={(a) => label(a)}
            onBack={() => setSelected(null)}
            toast={toast}
            onChange={(change) => {
              if (change === null) {
                if (finder) setSelected(null);
                else removeAndAdvance(selected);
              } else patch(selected, change);
              void load();
            }}
          />
        ) : (
          <div className="reader-empty muted">
            {finder
              ? 'Escolha uma mensagem encontrada para a abrir.'
              : 'Escolha uma mensagem para a ler.'}
          </div>
        )}
      </section>
    </div>
  );
}

const ACTION_DONE: Record<string, string> = {
  archive: 'Mensagem arquivada.',
  trash: 'Mensagem movida para o lixo.',
  star: 'Bandeira colocada.',
  unstar: 'Bandeira retirada.',
  restore: 'Devolvida à caixa de entrada.',
  unread: 'Marcada como não lida.',
};

function Reader({
  id,
  accountLabel,
  onBack,
  onChange,
  toast,
}: {
  id: string;
  accountLabel: (a: string) => string;
  onBack: () => void;
  onChange: (change: Partial<Item> | null) => void;
  toast: (msg: string, ok?: boolean) => void;
}) {
  const [m, setM] = useState<Full | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [replying, setReplying] = useState<ComposeMode | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const [viewer, setViewer] = useState<{ images: ViewerImage[]; index: number } | null>(null);
  /** Anexo aberto para ver (antes de guardar). */
  const [openAtt, setOpenAtt] = useState<{ url: string; attachment: Attachment } | null>(null);
  const [draft, setDraft] = useState<ComposePrefill | null>(null);

  /** Abre o rascunho na janela de escrita, já preenchido. */
  function continueDraft() {
    if (!m) return;
    const doc = new DOMParser().parseFromString(m.html, 'text/html');
    // Imagens de fora não passam para o novo e-mail (só as que colar de novo).
    doc.querySelectorAll('img').forEach((i) => i.remove());
    setDraft({
      accountId: m.accountId,
      to: m.to.map((a) => a.address).join(', '),
      cc: m.cc.map((a) => a.address).join(', '),
      subject: m.subject,
      html: doc.body.innerHTML,
    });
    setReplying(null);
    setTimeout(() => top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  useEffect(() => {
    api<Full>(`/mail/messages/${id}`)
      .then((r) => {
        setM(r);
        onChange({ isRead: true });
      })
      .catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const srcDoc = useMemo(() => {
    if (!m) return '';
    const origin = window.location.origin;
    const body = m.html.replace(/__CONNECTA_IMG__\//g, `${origin}/api/mail/image/`);
    // CSP: nada de scripts, nada de pedidos externos; só imagens do próprio e-Connecta.
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${origin} data:; style-src 'unsafe-inline'; font-src data:;">
<base target="_blank">
<style>body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:14px;line-height:1.5;color:#111;margin:0;padding:4px 2px;word-wrap:break-word;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}blockquote{margin-left:0}</style>
</head><body>${body}</body></html>`;
  }, [m]);

  function fit() {
    const f = frame.current;
    const doc = f?.contentDocument;
    // Links clicáveis, sempre num separador novo.
    wireLinks(doc);
    if (f && doc?.body)
      f.style.height = `${Math.max(200, doc.documentElement.scrollHeight + 20)}px`;
    // Imagens no texto da mensagem: clicar abre em ecrã grande (exceto se forem links).
    doc?.querySelectorAll('img').forEach((img) => {
      if (img.closest('a') || img.naturalWidth < 40) return;
      img.style.cursor = 'zoom-in';
      img.addEventListener('click', () => {
        const list = bodyImages();
        const i = list.findIndex((x) => x.src === img.src);
        setViewer({ images: list, index: Math.max(0, i) });
      });
    });
    // As imagens podem acabar de carregar depois: volta a acertar a altura.
    doc?.querySelectorAll('img').forEach((img) =>
      img.addEventListener('load', () => {
        if (f && doc?.body)
          f.style.height = `${Math.max(200, doc.documentElement.scrollHeight + 20)}px`;
      }),
    );
  }

  function bodyImages(): ViewerImage[] {
    const doc = frame.current?.contentDocument;
    if (!doc) return [];
    return Array.from(doc.querySelectorAll('img'))
      .filter((img) => !img.closest('a') && img.naturalWidth >= 40)
      .map((img, i) => ({ src: img.src, name: img.alt || `Imagem ${i + 1} da mensagem` }));
  }

  function openComposer(mode: ComposeMode) {
    setReplying(mode);
    // Garante que a janela de escrita fica à vista, logo abaixo dos botões.
    setTimeout(() => top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  async function act(action: string, change: Partial<Item> | null) {
    setBusy(action);
    setError(null);
    try {
      await api(`/mail/messages/${id}/${action}`, {});
      if (m && change) setM({ ...m, ...change });
      toast(ACTION_DONE[action] ?? 'Feito.');
      onChange(change);
    } catch (e) {
      const msg = (e as Error).message;
      setError(msg);
      toast(msg, false);
    } finally {
      setBusy(null);
    }
  }

  if (error && !m) return <div className="error">{error}</div>;
  if (!m) return <p className="muted pad">A abrir a mensagem…</p>;

  return (
    <div className="reader" ref={top}>
      <div className="reader-actions">
        <button className="btn btn-back back" onClick={onBack}>
          ← Voltar
        </button>
        {m.folder === 'drafts' && (
          <button className="btn btn-send" onClick={continueDraft}>
            ✎ Continuar a escrever
          </button>
        )}
        <button
          className={`btn btn-reply ${replying === 'reply' ? 'on' : ''}`}
          onClick={() => openComposer('reply')}
        >
          ↩ Responder
        </button>
        <button
          className={`btn btn-replyall ${replying === 'all' ? 'on' : ''}`}
          onClick={() => openComposer('all')}
        >
          ↩↩ Responder a todos
        </button>
        <button
          className={`btn btn-forward ${replying === 'forward' ? 'on' : ''}`}
          onClick={() => openComposer('forward')}
        >
          ↪ Reencaminhar
        </button>
        <a
          className="btn btn-calendar"
          title="Criar compromisso ou tarefa a partir deste e-mail"
          href={`/calendario?novo=1&email=${m.id}&titulo=${encodeURIComponent(m.subject || 'E-mail')}`}
        >
          📅 Agendar
        </a>
        {m.folder === 'junk' || m.folder === 'trash' ? (
          <button
            className="btn btn-archive"
            disabled={!!busy}
            onClick={() => act('restore', null)}
          >
            {busy === 'restore' ? 'A devolver…' : '↩ Devolver à caixa de entrada'}
          </button>
        ) : (
          <>
            <button
              className="btn btn-archive"
              disabled={!!busy}
              onClick={() => act('archive', null)}
            >
              {busy === 'archive' ? 'A arquivar…' : '🗄 Arquivar'}
            </button>
            <button className="btn btn-trash" disabled={!!busy} onClick={() => act('trash', null)}>
              {busy === 'trash' ? 'A apagar…' : '🗑 Apagar'}
            </button>
          </>
        )}
        <button
          className="btn btn-star"
          disabled={!!busy}
          onClick={() => act(m.isStarred ? 'unstar' : 'star', { isStarred: !m.isStarred })}
        >
          {m.isStarred ? '🚩 Tirar bandeira' : '⚐ Bandeira'}
        </button>
        <button
          className="btn btn-unread"
          disabled={!!busy}
          onClick={() => act('unread', { isRead: false })}
        >
          ✉ Marcar como não lida
        </button>
        <button
          className="btn btn-print"
          title="Imprimir só esta mensagem (cabeçalhos e texto)"
          onClick={() =>
            printMessage(
              {
                subject: m.subject,
                from: m.fromName ? `${m.fromName} <${m.fromAddress}>` : (m.fromAddress ?? ''),
                to: m.to.map(fmtAddr).join(', ') || '—',
                cc: m.cc.map(fmtAddr).join(', '),
                date: new Date(m.receivedAt).toLocaleString('pt-PT'),
                account: accountLabel(m.accountAddress),
                attachments: m.attachments.map((a) => a.filename),
              },
              frame.current,
            )
          }
        >
          🖨 Imprimir
        </button>
      </div>
      {error && <div className="error">{error}</div>}
      {draft && (
        <Composer
          mode="new"
          prefill={draft}
          onClose={(note, saved) => {
            setDraft(null);
            if (note) toast(note);
            // A versão nova ficou nos Rascunhos: a antiga sai.
            if (saved) {
              void api(`/mail/messages/${id}/trash`, {})
                .catch(() => undefined)
                .then(() => onChange(null));
            }
          }}
          onSent={(msg) => {
            setDraft(null);
            // O rascunho já foi enviado: tira-o da pasta Rascunhos.
            void api(`/mail/messages/${id}/trash`, {}).catch(() => undefined);
            toast(msg);
            onChange(null);
          }}
        />
      )}
      {replying && (
        <Composer
          key={replying}
          mode={replying}
          original={m}
          onClose={(note) => {
            setReplying(null);
            if (note) toast(note);
          }}
          onSent={(msg) => {
            setReplying(null);
            toast(msg);
          }}
        />
      )}
      <h2 className="reader-subject">{m.subject || '(sem assunto)'}</h2>
      <div className="reader-meta">
        <div>
          <strong>{m.fromName || m.fromAddress}</strong>{' '}
          {m.fromName && <span className="muted">&lt;{m.fromAddress}&gt;</span>}
        </div>
        <div className="muted small">
          Para: {m.to.map(fmtAddr).join(', ') || '—'}
          {m.cc.length > 0 && <> · Cc: {m.cc.map(fmtAddr).join(', ')}</>}
        </div>
        <div className="muted small">
          {new Date(m.receivedAt).toLocaleString('pt-PT')} · na conta{' '}
          {accountLabel(m.accountAddress)}
        </div>
      </div>
      {m.attachments.length > 0 && (
        <div className="attachments">
          {m.attachments.length > 1 && (
            <a
              className="btn btn-archive"
              href={`/api/mail/messages/${m.id}/attachments-zip`}
              download
              title="Descarrega todos os anexos de uma vez, num ficheiro .zip"
            >
              ⬇ Guardar todos ({m.attachments.length})
            </a>
          )}
          {m.attachments.map((a) => {
            const url = `/api/mail/messages/${m.id}/attachments/${encodeURIComponent(a.id)}`;
            if (looksLikeImage(a)) {
              const imgs = m.attachments.filter(looksLikeImage).map((x) => {
                const u = `/api/mail/messages/${m.id}/attachments/${encodeURIComponent(x.id)}`;
                return { src: `${u}?ver=1`, name: x.filename, download: u };
              });
              return (
                <button
                  key={a.id}
                  type="button"
                  className="att-thumb"
                  title={`Abrir ${a.filename}`}
                  onClick={() =>
                    setViewer({ images: imgs, index: imgs.findIndex((x) => x.name === a.filename) })
                  }
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`${url}?ver=1`} alt="" loading="lazy" />
                  <span>
                    🖼 {a.filename} <span className="muted">({fmtSize(a.size)})</span>
                  </span>
                </button>
              );
            }
            return (
              <button
                key={a.id}
                type="button"
                className="att-chip"
                title={`Abrir ${a.filename} (depois pode guardar)`}
                onClick={() => setOpenAtt({ url, attachment: a })}
              >
                📎 {a.filename} <span className="muted">({fmtSize(a.size)})</span>
              </button>
            );
          })}
        </div>
      )}
      {openAtt && (
        <AttachmentViewer
          url={openAtt.url}
          attachment={openAtt.attachment}
          onClose={() => setOpenAtt(null)}
          toast={toast}
        />
      )}
      {viewer && (
        <ImageViewer
          images={viewer.images}
          index={viewer.index}
          onIndex={(i) => setViewer({ ...viewer, index: i })}
          onClose={() => setViewer(null)}
        />
      )}
      <iframe
        ref={frame}
        className="reader-frame"
        title="Conteúdo da mensagem"
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcDoc={srcDoc}
        onLoad={fit}
      />
    </div>
  );
}
