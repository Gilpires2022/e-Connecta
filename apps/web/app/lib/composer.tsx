'use client';

import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { BodyEditor, BodyEditorHandle } from './body-editor';
import { CopiedMails, getCopiedMails, mailsAsUploads } from './copied-mails';

export interface Address {
  name?: string;
  address: string;
}

export interface Attachment {
  id: string;
  filename: string;
  contentType: string;
  size: number;
}

/** Mensagem original (para responder ou reencaminhar). */
export interface OriginalMessage {
  id: string;
  accountId: string;
  accountAddress: string;
  fromName: string | null;
  fromAddress: string | null;
  to: Address[];
  cc: Address[];
  subject: string;
  attachments: Attachment[];
}

interface Signature {
  id: string;
  name: string;
  text: string;
  images: { id: string; width: number }[];
  accounts: string[];
}

interface AccountOpt {
  id: string;
  address: string;
  provider: string;
  defaultSignatureId: string | null;
}

interface Uploaded {
  id: string;
  filename: string;
  size: number;
}

export type ComposeMode = 'new' | 'reply' | 'all' | 'forward';

export const ACCOUNT_LABEL: Record<string, string> = {
  'gilpires@hotmail.com': 'Hotmail',
  'gil.tangara@gmail.com': 'Gmail',
  'gilberto.pires@grupolampreia.com': 'Grupo Lampreia',
};

export function fmtSize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const TITLES: Record<ComposeMode, string> = {
  new: 'Nova mensagem',
  reply: 'Responder',
  all: 'Responder a todos',
  forward: 'Reencaminhar',
};

/**
 * Janela de escrita usada para e-mails novos, respostas e reencaminhamentos.
 * Escolhe-se a conta de envio e, de forma independente, a assinatura (que pode ser editada só para esta mensagem).
 */
/** Valores iniciais (ex.: continuar um rascunho). */
export interface ComposePrefill {
  accountId: string;
  to: string;
  cc: string;
  subject: string;
  html: string;
}

export function Composer({
  mode,
  original,
  prefill,
  initialUploads,
  onClose,
  onSent,
}: {
  mode: ComposeMode;
  original?: OriginalMessage;
  prefill?: ComposePrefill;
  /** Ficheiros já anexados ao abrir (ex.: e-mails reencaminhados como anexos). */
  initialUploads?: Uploaded[];
  /** note: aviso a mostrar (ex.: "Guardada nos Rascunhos"). saved: ficou guardada nos Rascunhos. */
  onClose: (note?: string, saved?: boolean) => void;
  onSent: (msg: string) => void;
}) {
  const [accounts, setAccounts] = useState<AccountOpt[]>([]);
  const [signatures, setSignatures] = useState<Signature[]>([]);
  const [accountId, setAccountId] = useState(prefill?.accountId ?? original?.accountId ?? '');
  const [signatureId, setSignatureId] = useState<string>('');
  const [signatureText, setSignatureText] = useState('');
  const [editSig, setEditSig] = useState(false);

  const me = original?.accountAddress.toLowerCase() ?? '';
  const initial = useMemo(() => {
    if (!original || mode === 'new' || mode === 'forward') return { to: '', cc: '' };
    const to = original.fromAddress ?? '';
    const cc =
      mode === 'all'
        ? [...original.to, ...original.cc]
            .map((a) => a.address)
            .filter((a, i, arr) => a !== me && a !== to && arr.indexOf(a) === i)
            .join(', ')
        : '';
    return { to, cc };
  }, [original, mode, me]);

  const [to, setTo] = useState(prefill?.to ?? initial.to);
  const [cc, setCc] = useState(prefill?.cc ?? initial.cc);
  const [bcc, setBcc] = useState('');
  const [showBcc, setShowBcc] = useState(false);
  const [subject, setSubject] = useState(() => {
    if (prefill) return prefill.subject;
    if (!original) return '';
    if (mode === 'forward')
      return /^(fwd?|enc|rv):/i.test(original.subject)
        ? original.subject
        : `Fwd: ${original.subject}`;
    return /^(re|res|ans):/i.test(original.subject) ? original.subject : `Re: ${original.subject}`;
  });
  const editor = useRef<BodyEditorHandle>(null);
  const [pasting, setPasting] = useState(0);
  const [uploads, setUploads] = useState<Uploaded[]>(initialUploads ?? []);
  /** E-mails copiados na lista, prontos a colar como anexos. */
  const [copied, setCopied] = useState<CopiedMails | null>(null);
  const [pastingMails, setPastingMails] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [keepAtts, setKeepAtts] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ---------- Rascunho automático ----------
  /** Há alterações ainda não guardadas nos Rascunhos. */
  const dirty = useRef(Boolean(initialUploads?.length));
  /** Rascunho guardado antes (substituído pela versão seguinte, apagado ao enviar). */
  const savedDraft = useRef<{ accountId: string; providerId: string } | null>(null);
  const saving = useRef<Promise<boolean> | null>(null);
  /** A mensagem já foi enviada ou fechada pelo botão: nada a guardar ao sair. */
  const finished = useRef(false);
  /** Último texto do editor (o editor pode já não existir quando a janela de escrita desaparece). */
  const lastHtml = useRef(prefill?.html ?? '');
  const lastEmpty = useRef(!prefill?.html);
  const autoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [draftNote, setDraftNote] = useState('');

  /** Algo mudou: guarda sozinho 15 segundos depois da última alteração. */
  const touch = () => {
    dirty.current = true;
    if (editor.current) {
      lastHtml.current = editor.current.getHtml();
      lastEmpty.current = editor.current.isEmpty();
    }
    if (autoTimer.current) clearTimeout(autoTimer.current);
    autoTimer.current = setTimeout(() => void saveRef.current(), 15_000);
  };

  function hasContent() {
    const empty = editor.current ? editor.current.isEmpty() : lastEmpty.current;
    return Boolean(
      to.trim() || cc.trim() || bcc.trim() || subject.trim() || uploads.length || !empty,
    );
  }

  function draftBody() {
    const html = editor.current ? editor.current.getHtml() : lastHtml.current;
    lastHtml.current = html;
    return {
      accountId,
      to,
      cc,
      bcc,
      subject,
      html,
      signatureId: signatureId || null,
      signatureText: sig && signatureText !== sig.text ? signatureText : undefined,
      uploadIds: uploads.map((u) => u.id),
      includeAttachments: keepAtts,
      kind: mode,
      originalId: original?.id,
      replace: savedDraft.current,
    };
  }

  /** Guarda nos Rascunhos (só se houver alterações). Devolve true se ficou guardada. */
  async function saveDraft(): Promise<boolean> {
    if (saving.current) await saving.current;
    if (finished.current || !dirty.current || !accountId || !hasContent()) return false;
    dirty.current = false;
    const job = api<{ accountId: string; providerId: string }>('/mail/drafts', draftBody())
      .then((r) => {
        if (r.providerId) savedDraft.current = r;
        setDraftNote(
          `Guardada nos Rascunhos às ${new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}`,
        );
        return true;
      })
      .catch((e) => {
        dirty.current = true; // tenta de novo mais tarde
        setDraftNote(`Não foi possível guardar nos Rascunhos: ${(e as Error).message}`);
        if (autoTimer.current) clearTimeout(autoTimer.current);
        autoTimer.current = setTimeout(() => void saveRef.current(), 30_000);
        return false;
      })
      .finally(() => {
        saving.current = null;
      });
    saving.current = job;
    return job;
  }
  // A versão mais recente (com o texto atual), para os temporizadores e para a saída.
  const saveRef = useRef(saveDraft);
  saveRef.current = saveDraft;
  const leaveRef = useRef(() => {});
  leaveRef.current = () => {
    if (finished.current || !dirty.current || !accountId || !hasContent()) return;
    dirty.current = false;
    void fetch('/api/mail/drafts', {
      method: 'POST',
      keepalive: true,
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(draftBody()),
    }).catch(() => undefined);
  };

  useEffect(() => {
    // Se fechar o separador, recarregar a página (F5) ou o navegador a meio, guarda o que estiver escrito.
    const leave = () => leaveRef.current();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      if (autoTimer.current) clearTimeout(autoTimer.current);
      // A janela de escrita desapareceu sem Fechar nem Enviar (ex.: abriu outra mensagem): guarda.
      leave();
    };
  }, []);

  /** Fechar: guarda primeiro nos Rascunhos o que foi escrito e não enviado. */
  async function close() {
    const now = await saveDraft();
    finished.current = true;
    const saved = now || Boolean(savedDraft.current);
    onClose(saved ? 'A mensagem não enviada ficou guardada nos Rascunhos.' : undefined, saved);
  }

  useEffect(() => {
    api<{ accounts: AccountOpt[]; signatures: Signature[] }>('/mail/compose-options')
      .then((r) => {
        setAccounts(r.accounts);
        setSignatures(r.signatures);
        const acc =
          r.accounts.find((a) => a.id === (prefill?.accountId ?? original?.accountId ?? '')) ??
          r.accounts[0];
        if (acc) {
          setAccountId(acc.id);
          const sig = r.signatures.find((s) => s.id === acc.defaultSignatureId);
          setSignatureId(sig?.id ?? '');
          setSignatureText(sig?.text ?? '');
        }
      })
      .catch((e) => setError((e as Error).message));
    // Só ao carregar: mudar o prefill não deve repor a conta/assinatura escolhidas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [original?.accountId]);

  function chooseAccount(id: string) {
    setAccountId(id);
    // Ao trocar de conta, sugere a assinatura dessa conta.
    const acc = accounts.find((a) => a.id === id);
    const sig = signatures.find((s) => s.id === acc?.defaultSignatureId);
    setSignatureId(sig?.id ?? '');
    setSignatureText(sig?.text ?? '');
    setEditSig(false);
  }

  function chooseSignature(id: string) {
    setSignatureId(id);
    setSignatureText(signatures.find((s) => s.id === id)?.text ?? '');
    setEditSig(false);
  }

  function addFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    void attachFiles(files);
  }

  /** Carrega ficheiros para anexar (do botão 📎 ou arrastados para a mensagem). */
  async function attachFiles(files: File[]) {
    for (const f of files) {
      if (f.size > 20 * 1024 * 1024) {
        setError(`${f.name} tem mais de 20 MB.`);
        continue;
      }
      setUploading((n) => n + 1);
      try {
        const fd = new FormData();
        fd.append('file', f, f.name);
        const res = await fetch('/api/mail/uploads', {
          method: 'POST',
          body: fd,
          credentials: 'same-origin',
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.message ?? 'Falhou o envio do ficheiro.');
        setUploads((u) => [...u, data as Uploaded]);
        touch();
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  // Vê se há e-mails copiados (também quando volta a esta janela).
  useEffect(() => {
    const check = () => setCopied(getCopiedMails());
    check();
    window.addEventListener('focus', check);
    window.addEventListener('storage', check);
    return () => {
      window.removeEventListener('focus', check);
      window.removeEventListener('storage', check);
    };
  }, []);

  /** Cola os e-mails copiados na lista: entram como anexos (.eml). */
  async function pasteMails() {
    const c = getCopiedMails();
    if (!c) return;
    setPastingMails(true);
    try {
      const added = await mailsAsUploads(c.ids);
      setUploads((u) => [...u, ...added.filter((a) => !u.some((x) => x.filename === a.filename))]);
      touch();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPastingMails(false);
    }
  }

  /** Ctrl+V com e-mails copiados no e-Connecta: anexa-os em vez de colar o texto. */
  function onPasteText(text: string): boolean {
    const c = getCopiedMails();
    if (!c || text.replace(/\r\n/g, '\n').trim() !== c.text.trim()) return false;
    void pasteMails();
    return true;
  }

  async function removeUpload(id: string) {
    setUploads((u) => u.filter((x) => x.id !== id));
    touch();
    await api(`/mail/uploads/${id}`, undefined, 'DELETE').catch(() => undefined);
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    if (saving.current) await saving.current;
    const sig = signatures.find((s) => s.id === signatureId);
    const body = {
      discardDraft: savedDraft.current,
      accountId,
      to,
      cc,
      bcc,
      subject,
      html: editor.current?.getHtml() ?? '',
      signatureId: signatureId || null,
      // Só manda texto próprio se foi alterado nesta mensagem.
      signatureText: sig && signatureText !== sig.text ? signatureText : undefined,
      uploadIds: uploads.map((u) => u.id),
      includeAttachments: keepAtts,
    };
    try {
      if (mode === 'new') await api('/mail/send', body);
      else if (mode === 'forward') await api(`/mail/messages/${original!.id}/forward`, body);
      else await api(`/mail/messages/${original!.id}/reply`, body);
      dirty.current = false;
      finished.current = true;
      savedDraft.current = null;
      const from = accounts.find((a) => a.id === accountId)?.address ?? '';
      onSent(`Mensagem enviada a partir de ${from}.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const sig = signatures.find((s) => s.id === signatureId);

  return (
    <form className="composer" onSubmit={send}>
      <div className="composer-head">
        <strong>{TITLES[mode]}</strong>
        <div style={{ display: 'flex', gap: 8 }}>
          <label className="btn btn-attach" title="Anexar ficheiros">
            📎 Anexar
            <input type="file" multiple onChange={addFiles} hidden />
          </label>
          <button
            type="submit"
            className="btn btn-send"
            disabled={busy || uploading > 0 || pasting > 0 || pastingMails || !accountId}
          >
            {busy ? 'A enviar…' : '➤ Enviar'}
          </button>
          <button type="button" className="btn btn-back" onClick={() => void close()}>
            ✕ Fechar
          </button>
        </div>
      </div>
      {error && <div className="error">{error}</div>}

      <div className="composer-grid">
        <label htmlFor="c-from">De</label>
        <select
          id="c-from"
          value={accountId}
          onChange={(e) => {
            touch();
            chooseAccount(e.target.value);
          }}
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {ACCOUNT_LABEL[a.address] ? `${ACCOUNT_LABEL[a.address]} — ${a.address}` : a.address}
            </option>
          ))}
        </select>

        <label htmlFor="c-to">Para</label>
        <input
          id="c-to"
          value={to}
          onChange={(e) => {
            touch();
            setTo(e.target.value);
          }}
          placeholder="email@exemplo.pt, outro@exemplo.pt"
        />

        <label htmlFor="c-cc">Cc</label>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            id="c-cc"
            value={cc}
            onChange={(e) => {
              touch();
              setCc(e.target.value);
            }}
            placeholder="(opcional)"
          />
          {!showBcc && (
            <button type="button" className="btn btn-back" onClick={() => setShowBcc(true)}>
              Bcc
            </button>
          )}
        </div>

        {showBcc && (
          <>
            <label htmlFor="c-bcc">Bcc</label>
            <input
              id="c-bcc"
              value={bcc}
              onChange={(e) => {
                touch();
                setBcc(e.target.value);
              }}
              placeholder="Cópia oculta"
            />
          </>
        )}

        <label htmlFor="c-subject">Assunto</label>
        <input
          id="c-subject"
          value={subject}
          onChange={(e) => {
            touch();
            setSubject(e.target.value);
          }}
          required
        />
      </div>

      <div className="composer-atts">
        <label className="btn btn-attach">
          📎 Anexar ficheiros
          <input type="file" multiple onChange={addFiles} hidden />
        </label>
        {uploads.length === 0 && uploading === 0 && (
          <span className="muted small">ou arraste documentos para dentro da mensagem</span>
        )}
        {copied && (
          <button
            type="button"
            className="btn btn-attach"
            disabled={pastingMails}
            title="Junta como anexos os e-mails que copiou na lista"
            onClick={() => void pasteMails()}
          >
            {pastingMails
              ? 'A colar…'
              : `📋 Colar ${copied.ids.length === 1 ? 'o e-mail copiado' : `os ${copied.ids.length} e-mails copiados`}`}
          </button>
        )}
        {uploading > 0 && <span className="muted small">A carregar {uploading} ficheiro(s)…</span>}
        {uploads.map((u) => (
          <span key={u.id} className="att-chip">
            {u.filename} <span className="muted">({fmtSize(u.size)})</span>
            <button
              type="button"
              aria-label={`Retirar ${u.filename}`}
              onClick={() => removeUpload(u.id)}
            >
              ×
            </button>
          </span>
        ))}
        {mode === 'forward' && (original?.attachments.length ?? 0) > 0 && (
          <label className="keep-atts">
            <input
              type="checkbox"
              checked={keepAtts}
              onChange={(e) => setKeepAtts(e.target.checked)}
            />
            Incluir os {original!.attachments.length} anexo(s) da mensagem original
          </label>
        )}
      </div>
      <BodyEditor
        initialHtml={prefill?.html}
        ref={editor}
        onError={(m) => setError(m)}
        onBusy={setPasting}
        onFiles={(files) => void attachFiles(files)}
        onInput={touch}
        onPasteText={onPasteText}
      />

      <div className="composer-sig">
        <div className="composer-sig-head">
          <label htmlFor="c-sig">Assinatura</label>
          <select id="c-sig" value={signatureId} onChange={(e) => chooseSignature(e.target.value)}>
            <option value="">Sem assinatura</option>
            {signatures.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {sig && (
            <button type="button" className="btn btn-back" onClick={() => setEditSig((v) => !v)}>
              {editSig ? 'Fechar edição' : 'Editar só nesta mensagem'}
            </button>
          )}
        </div>
        {sig &&
          (editSig ? (
            <textarea
              rows={7}
              value={signatureText}
              onChange={(e) => {
                touch();
                setSignatureText(e.target.value);
              }}
            />
          ) : (
            <div className="sig-preview">
              <div style={{ whiteSpace: 'pre-wrap' }}>{signatureText}</div>
              {sig.images.length > 0 && (
                <div className="sig-logos">
                  {sig.images.map((i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={i.id} src={`/api/signatures/images/${i.id}`} width={i.width} alt="" />
                  ))}
                </div>
              )}
            </div>
          ))}
      </div>

      <div className="composer-actions">
        <button
          type="submit"
          className="btn btn-send"
          disabled={busy || uploading > 0 || pasting > 0 || pastingMails || !accountId}
        >
          {busy ? 'A enviar…' : '➤ Enviar'}
        </button>
        <button type="button" className="btn btn-back" onClick={() => void close()}>
          Cancelar
        </button>
        {draftNote && <span className="muted small">{draftNote}</span>}
      </div>
    </form>
  );
}
