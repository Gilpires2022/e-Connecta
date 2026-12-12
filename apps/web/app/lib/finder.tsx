'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { Attachment, Composer, ComposePrefill, fmtSize } from './composer';
import { ImageViewer, looksLikeImage, ViewerImage } from './image-viewer';
import { printMessage, wireLinks } from './message-tools';
import { AttachmentViewer } from './attachment-viewer';

/**
 * "Procurar mensagem": uma só pesquisa nas pastas do e-Connecta e no arquivo do OneDrive (.eml).
 * Filtros: palavras (assunto/texto), pessoa, conta, pasta, datas e anexos.
 */

type Folder = 'inbox' | 'drafts' | 'sent' | 'archive' | 'junk' | 'trash';

export interface Found {
  source: 'connecta' | 'archive';
  id: string;
  accountId: string | null;
  accountAddress: string | null;
  fromName: string | null;
  fromAddress: string | null;
  toFirst: string | null;
  subject: string;
  snippet: string;
  receivedAt: string;
  hasAttachments: boolean;
  isRead: boolean;
  folder: Folder | null;
  archiveKind: 'recebidos' | 'enviados' | null;
  person: string | null;
}

interface ArchiveStatus {
  available: boolean;
  ready: boolean;
  count: number;
  done: number;
  total: number;
  folder: string;
}

export interface FinderFilters {
  q: string;
  scope: 'all' | 'subject';
  person: string;
  account: string;
  where: string;
  from: string;
  to: string;
  attachments: boolean;
}

export const EMPTY_FILTERS: FinderFilters = {
  q: '',
  scope: 'all',
  person: '',
  account: '',
  where: '',
  from: '',
  to: '',
  attachments: false,
};

const FOLDER_TAG: Record<Folder, string> = {
  inbox: '📥 Caixa de entrada',
  drafts: '📝 Rascunhos',
  sent: '📤 Enviados',
  archive: '🗄 Arquivo',
  junk: '⚠️ Lixo eletrónico',
  trash: '🗑 Eliminados',
};

function iso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Atalhos de datas: preenchem o "Desde" e o "Até". */
const QUICK_DATES: { label: string; range: () => [string, string] }[] = [
  { label: 'Qualquer data', range: () => ['', ''] },
  { label: 'Últimos 7 dias', range: () => [iso(new Date(Date.now() - 6 * 86_400_000)), ''] },
  { label: 'Últimos 30 dias', range: () => [iso(new Date(Date.now() - 29 * 86_400_000)), ''] },
  { label: 'Este ano', range: () => [`${new Date().getFullYear()}-01-01`, ''] },
  {
    label: 'Ano passado',
    range: () => {
      const y = new Date().getFullYear() - 1;
      return [`${y}-01-01`, `${y}-12-31`];
    },
  },
];

function when(isoDate: string) {
  const d = new Date(isoDate);
  const now = new Date();
  if (d.toDateString() === now.toDateString())
    return d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('pt-PT', {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

function hasCriteria(f: FinderFilters) {
  return Boolean(
    f.q.trim() || f.person.trim() || f.account || f.where || f.from || f.to || f.attachments,
  );
}

export function Finder({
  initial,
  accounts,
  colors,
  accountLabel,
  selectedKey,
  onOpen,
  onClose,
}: {
  initial: FinderFilters;
  accounts: { id: string; address: string }[];
  colors: Map<string, string>;
  accountLabel: (a: string) => string;
  selectedKey: string | null;
  onOpen: (item: Found) => void;
  onClose: () => void;
}) {
  const [f, setF] = useState<FinderFilters>(initial);
  const [results, setResults] = useState<Found[] | null>(null);
  const [total, setTotal] = useState(0);
  const [archive, setArchive] = useState<ArchiveStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [people, setPeople] = useState<string[]>([]);
  const seq = useRef(0);
  const textRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    textRef.current?.focus();
    api<string[]>('/mail/search/people')
      .then(setPeople)
      .catch(() => undefined);
  }, []);

  // O texto que vem da barra da lista (ex.: escreveu e carregou Enter) entra nos filtros.
  useEffect(() => setF((old) => ({ ...old, q: initial.q })), [initial.q]);

  async function run(filters: FinderFilters) {
    if (!hasCriteria(filters)) {
      setResults(null);
      return;
    }
    const mine = ++seq.current;
    setBusy(true);
    const p = new URLSearchParams();
    if (filters.q.trim()) p.set('q', filters.q.trim());
    if (filters.scope === 'subject') p.set('scope', 'subject');
    if (filters.person.trim()) p.set('person', filters.person.trim());
    if (filters.account) p.set('account', filters.account);
    if (filters.where) p.set('where', filters.where);
    if (filters.from) p.set('from', filters.from);
    if (filters.to) p.set('to', filters.to);
    if (filters.attachments) p.set('attachments', '1');
    try {
      const r = await api<{ total: number; results: Found[]; archive: ArchiveStatus }>(
        `/mail/search?${p.toString()}`,
      );
      if (mine !== seq.current) return;
      setResults(r.results);
      setTotal(r.total);
      setArchive(r.archive);
      setError(null);
    } catch (e) {
      if (mine === seq.current) setError((e as Error).message);
    } finally {
      if (mine === seq.current) setBusy(false);
    }
  }

  // Procura sozinho pouco depois de mudar um filtro (não é preciso carregar em nada).
  useEffect(() => {
    const t = setTimeout(() => void run(f), f.q || f.person ? 450 : 50);
    return () => clearTimeout(t);
  }, [f]);

  // Enquanto o arquivo do OneDrive está a ser preparado pela primeira vez, volta a procurar.
  useEffect(() => {
    if (!archive || archive.ready || !results) return;
    const t = setTimeout(() => void run(f), 3000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [archive, results]);

  const set = <K extends keyof FinderFilters>(k: K, v: FinderFilters[K]) =>
    setF((old) => ({ ...old, [k]: v }));
  const quick = QUICK_DATES.findIndex((d) => {
    const [a, b] = d.range();
    return a === f.from && b === f.to;
  });

  return (
    <div className="finder">
      <form
        className="finder-form"
        onSubmit={(e) => {
          e.preventDefault();
          void run(f);
        }}
      >
        <div className="finder-head">
          <strong>🔍 Procurar mensagem</strong>
          <button type="button" className="btn btn-back" onClick={onClose}>
            ✕ Fechar
          </button>
        </div>

        <label className="finder-field">
          <span>O que procura?</span>
          <input
            ref={textRef}
            value={f.q}
            onChange={(e) => set('q', e.target.value)}
            placeholder="Palavras do assunto ou do texto"
          />
        </label>
        <div className="finder-scope">
          <label className="check small">
            <input
              type="radio"
              name="scope"
              checked={f.scope === 'all'}
              onChange={() => set('scope', 'all')}
            />
            No assunto e no texto
          </label>
          <label className="check small">
            <input
              type="radio"
              name="scope"
              checked={f.scope === 'subject'}
              onChange={() => set('scope', 'subject')}
            />
            Só no assunto
          </label>
        </div>

        <label className="finder-field">
          <span>Pessoa (enviou ou recebeu)</span>
          <input
            value={f.person}
            onChange={(e) => set('person', e.target.value)}
            placeholder="Nome ou e-mail"
            list="finder-people"
          />
          <datalist id="finder-people">
            {people.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>

        <div className="finder-grid">
          <label className="finder-field">
            <span>Conta</span>
            <select value={f.account} onChange={(e) => set('account', e.target.value)}>
              <option value="">Todas as contas</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {accountLabel(a.address)}
                </option>
              ))}
            </select>
          </label>
          <label className="finder-field">
            <span>Onde</span>
            <select value={f.where} onChange={(e) => set('where', e.target.value)}>
              <option value="">Em todo o lado</option>
              <optgroup label="No e-Connecta">
                <option value="connecta">Todas as pastas do e-Connecta</option>
                {(Object.keys(FOLDER_TAG) as Folder[]).map((k) => (
                  <option key={k} value={k}>
                    {FOLDER_TAG[k]}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Arquivo no OneDrive">
                <option value="arquivo">🗂 Todo o arquivo</option>
                <option value="arquivo-recebidos">🗂 Recebidos de (arquivo)</option>
                <option value="arquivo-enviados">🗂 Enviados para (arquivo)</option>
              </optgroup>
            </select>
          </label>
          <label className="finder-field">
            <span>Desde</span>
            <input type="date" value={f.from} onChange={(e) => set('from', e.target.value)} />
          </label>
          <label className="finder-field">
            <span>Até</span>
            <input type="date" value={f.to} onChange={(e) => set('to', e.target.value)} />
          </label>
        </div>
        <div className="mail-filters finder-dates">
          {QUICK_DATES.map((d, i) => (
            <button
              key={d.label}
              type="button"
              className={`chip ${quick === i ? 'active' : ''}`}
              onClick={() => {
                const [a, b] = d.range();
                setF((old) => ({ ...old, from: a, to: b }));
              }}
            >
              {d.label}
            </button>
          ))}
        </div>

        <div className="finder-actions">
          <label className="check">
            <input
              type="checkbox"
              checked={f.attachments}
              onChange={(e) => set('attachments', e.target.checked)}
            />
            📎 Só com anexos
          </label>
          <span style={{ flex: 1 }} />
          {hasCriteria(f) && (
            <button type="button" className="linklike small" onClick={() => setF(EMPTY_FILTERS)}>
              Limpar
            </button>
          )}
          <button type="submit" className="small-primary">
            🔍 Procurar
          </button>
        </div>
      </form>

      <div className="finder-status muted small">
        {error ? (
          <span className="error">{error}</span>
        ) : !results ? (
          'Escreva uma palavra, um nome ou escolha um filtro.'
        ) : busy && !results.length ? (
          'A procurar…'
        ) : (
          <>
            <strong>{total}</strong> mensage{total === 1 ? 'm encontrada' : 'ns encontradas'}
            {total > results.length && ` (a mostrar as ${results.length} mais recentes)`}
            {busy && ' · a procurar…'}
          </>
        )}
        {archive && !archive.ready && archive.total > 0 && (
          <div className="finder-prep">
            A preparar o arquivo do OneDrive pela primeira vez: {archive.done} de {archive.total}{' '}
            mensagens. Os resultados do arquivo vão aparecendo.
          </div>
        )}
      </div>

      <ul>
        {(results ?? []).map((m) => {
          const key = `${m.source}:${m.id}`;
          const outgoing =
            m.folder === 'sent' || m.folder === 'drafts' || m.archiveKind === 'enviados';
          return (
            <li
              key={key}
              className={`mail-row ${m.isRead ? '' : 'unread'} ${selectedKey === key ? 'selected' : ''}`}
              onClick={() => onOpen(m)}
            >
              <span
                className="acc-bar"
                style={{ background: m.accountId ? colors.get(m.accountId) : '#94a3b8' }}
              />
              <div className="mail-row-main">
                <div className="mail-row-top">
                  <span className="from">
                    {outgoing
                      ? `Para: ${m.toFirst ?? '—'}`
                      : m.fromName || m.fromAddress || '(sem remetente)'}
                  </span>
                  <span className="date">{when(m.receivedAt)}</span>
                </div>
                <div className="subject">
                  {m.hasAttachments && <span title="Tem anexos">📎 </span>}
                  {m.subject || '(sem assunto)'}
                </div>
                <div className="snippet">
                  <span className={`folder-tag ${m.source === 'archive' ? 'tag-archive' : ''}`}>
                    {m.source === 'archive'
                      ? `🗂 OneDrive · ${m.archiveKind === 'enviados' ? 'Enviados' : 'Recebidos'}`
                      : FOLDER_TAG[m.folder ?? 'inbox']}
                  </span>
                  {m.snippet}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface ArchiveFull {
  id: string;
  kind: 'recebidos' | 'enviados';
  person: string;
  file: string;
  fromName: string | null;
  fromAddress: string | null;
  to: { name?: string; address: string }[];
  cc: { name?: string; address: string }[];
  subject: string;
  receivedAt: string;
  attachments: Attachment[];
  html: string;
}

const fmtAddr = (a: { name?: string; address: string }) =>
  a.name ? `${a.name} <${a.address}>` : a.address;

/** Mensagem do arquivo do OneDrive: só para ler (o original está no ficheiro .eml). */
export function ArchiveReader({
  id,
  accountId,
  onBack,
  toast,
}: {
  id: string;
  accountId: string | null;
  onBack: () => void;
  toast: (msg: string, ok?: boolean) => void;
}) {
  const [m, setM] = useState<ArchiveFull | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ images: ViewerImage[]; index: number } | null>(null);
  /** Anexo aberto para ver (antes de guardar). */
  const [openAtt, setOpenAtt] = useState<{ url: string; attachment: Attachment } | null>(null);
  const [writing, setWriting] = useState<ComposePrefill | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const base = `/api/mail/archive/messages/${id}`;

  useEffect(() => {
    api<ArchiveFull>(`/mail/archive/messages/${id}`)
      .then(setM)
      .catch((e) => setError((e as Error).message));
  }, [id]);

  const srcDoc = useMemo(() => {
    if (!m) return '';
    const origin = window.location.origin;
    const body = m.html.replace(/__CONNECTA_IMG__\//g, `${origin}/api/mail/image/`);
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${origin} data:; style-src 'unsafe-inline'; font-src data:;">
<base target="_blank">
<style>body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:14px;line-height:1.5;color:#111;margin:0;padding:4px 2px;word-wrap:break-word;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}blockquote{margin-left:0}</style>
</head><body>${body}</body></html>`;
  }, [m]);

  function fit() {
    const fr = frame.current;
    const doc = fr?.contentDocument;
    const resize = () => {
      if (fr && doc?.body)
        fr.style.height = `${Math.max(200, doc.documentElement.scrollHeight + 20)}px`;
    };
    // Links clicáveis, sempre num separador novo.
    wireLinks(doc);
    resize();
    doc?.querySelectorAll('img').forEach((img) => img.addEventListener('load', resize));
  }

  async function reveal() {
    try {
      await api(`/mail/archive/messages/${id}/reveal`, {});
      toast('A abrir a pasta no Explorador do Windows…');
    } catch (e) {
      toast((e as Error).message, false);
    }
  }

  function writeTo() {
    if (!m) return;
    const to =
      m.kind === 'enviados' ? m.to.map((a) => a.address).join(', ') : (m.fromAddress ?? '');
    const subject = /^(re|res|resp)\s*:/i.test(m.subject) ? m.subject : `RE: ${m.subject}`;
    setWriting({ accountId: accountId ?? '', to, cc: '', subject, html: '' });
  }

  if (error && !m) return <div className="error">{error}</div>;
  if (!m) return <p className="muted pad">A abrir a mensagem do arquivo…</p>;

  const imgs = m.attachments.filter(looksLikeImage).map((x) => {
    const u = `${base}/attachments/${encodeURIComponent(x.id)}`;
    return { src: `${u}?ver=1`, name: x.filename, download: u };
  });

  return (
    <div className="reader">
      <div className="reader-actions">
        <button className="btn btn-back back" onClick={onBack}>
          ← Voltar
        </button>
        <button
          className="btn btn-reply"
          onClick={writeTo}
          title="Escrever uma nova mensagem a esta pessoa"
        >
          ✎ Escrever a {m.kind === 'enviados' ? 'quem recebeu' : 'quem enviou'}
        </button>
        <button
          className="btn btn-archive"
          onClick={() => void reveal()}
          title="Mostra o ficheiro na pasta do OneDrive"
        >
          📂 Mostrar no OneDrive
        </button>
        <a
          className="btn btn-forward"
          href={`${base}/eml`}
          download
          title="Descarrega a mensagem (abre no Outlook)"
        >
          ⬇ Descarregar mensagem
        </a>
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
                attachments: m.attachments.map((a) => a.filename),
              },
              frame.current,
            )
          }
        >
          🖨 Imprimir
        </button>
      </div>
      <div className="archive-note small">
        🗂 Guardada no arquivo do OneDrive, em{' '}
        <strong>{m.kind === 'enviados' ? 'Enviados para' : 'Recebidos de'}</strong>
        {m.person && <> › {m.person}</>}. Já não está no servidor de e-mail; aqui pode lê-la e
        guardar os anexos.
      </div>
      {writing && (
        <Composer
          mode="new"
          prefill={writing}
          onClose={(note) => {
            setWriting(null);
            if (note) toast(note);
          }}
          onSent={(msg) => {
            setWriting(null);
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
        <div className="muted small">{new Date(m.receivedAt).toLocaleString('pt-PT')}</div>
      </div>
      {m.attachments.length > 0 && (
        <div className="attachments">
          {m.attachments.length > 1 && (
            <a className="btn btn-archive" href={`${base}/attachments-zip`} download>
              ⬇ Guardar todos ({m.attachments.length})
            </a>
          )}
          {m.attachments.map((a) => {
            const url = `${base}/attachments/${encodeURIComponent(a.id)}`;
            if (looksLikeImage(a)) {
              return (
                <button
                  key={a.id}
                  type="button"
                  className="att-thumb"
                  title={`Abrir ${a.filename}`}
                  onClick={() =>
                    setViewer({
                      images: imgs,
                      index: Math.max(
                        0,
                        imgs.findIndex((x) => x.name === a.filename),
                      ),
                    })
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
