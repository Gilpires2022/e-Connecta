'use client';

import { useEffect, useState } from 'react';

/**
 * Anexos: abrir primeiro para ver (PDF, texto, som, vídeo) e depois "Guardar como…",
 * escolhendo a pasta e o nome do ficheiro.
 */

type SavePicker = (opts: { suggestedName?: string }) => Promise<{
  createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }>;
}>;

/**
 * "Guardar como…": abre a janela do Windows para escolher a pasta e o nome.
 * Em navegadores sem essa janela, o ficheiro vai para as Transferências.
 * Devolve false se a pessoa cancelar.
 */
export async function saveFileAs(name: string, getBlob: () => Promise<Blob>): Promise<boolean> {
  const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  if (picker) {
    let handle;
    try {
      handle = await picker({ suggestedName: name });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false; // cancelou
      handle = null; // a janela não abriu: usa o modo normal
    }
    if (handle) {
      const w = await handle.createWritable();
      await w.write(await getBlob());
      await w.close();
      return true;
    }
  }
  const url = URL.createObjectURL(await getBlob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/** Descarrega o ficheiro do e-Connecta (sem o abrir). */
export async function fetchBlob(url: string): Promise<Blob> {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error('Não foi possível abrir o anexo.');
  return res.blob();
}

type Kind = 'pdf' | 'text' | 'audio' | 'video' | 'none';

const TEXT_EXT = /\.(txt|csv|log|md|json|xml|ics|vcf)$/i;
const AUDIO_EXT = /\.(mp3|wav|ogg|m4a)$/i;
const VIDEO_EXT = /\.(mp4|webm)$/i;

async function detect(blob: Blob, a: { filename: string; contentType: string }): Promise<Kind> {
  const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...head) === '%PDF-') return 'pdf';
  if (TEXT_EXT.test(a.filename) || /^text\/(plain|csv|calendar|vcard)/i.test(a.contentType))
    return 'text';
  if (AUDIO_EXT.test(a.filename) || /^audio\//i.test(a.contentType)) return 'audio';
  if (VIDEO_EXT.test(a.filename) || /^video\/(mp4|webm)/i.test(a.contentType)) return 'video';
  return 'none';
}

async function readText(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const utf8 = new TextDecoder('utf-8').decode(buf);
  // Ficheiros antigos do Windows não vêm em UTF-8.
  return utf8.includes('�') ? new TextDecoder('windows-1252').decode(buf) : utf8;
}

const MIME: Record<Kind, string> = {
  pdf: 'application/pdf',
  text: 'text/plain',
  audio: 'audio/mpeg',
  video: 'video/mp4',
  none: 'application/octet-stream',
};

/** Documentos que o e-Connecta pode abrir no programa do computador (igual à lista do servidor). */
const LOCAL_OPEN =
  /\.(docx?|dotx|rtf|odt|xlsx?|xltx|csv|ods|pptx?|ppsx|odp|pdf|txt|docm|xlsm|pptm)$/i;

function programName(filename: string): string {
  if (/\.(docx?|dotx|rtf|odt|docm)$/i.test(filename)) return 'Word';
  if (/\.(xlsx?|xltx|csv|ods|xlsm)$/i.test(filename)) return 'Excel';
  if (/\.(pptx?|ppsx|odp|pptm)$/i.test(filename)) return 'PowerPoint';
  return 'programa do computador';
}

export function AttachmentViewer({
  url,
  attachment,
  onClose,
  toast,
}: {
  /** Endereço do anexo no e-Connecta. */
  url: string;
  attachment: { filename: string; contentType: string; size: number };
  onClose: () => void;
  toast: (msg: string, ok?: boolean) => void;
}) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [kind, setKind] = useState<Kind | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    let objUrl: string | null = null;
    (async () => {
      try {
        const b = await fetchBlob(url);
        const k = await detect(b, attachment);
        if (!alive) return;
        setBlob(b);
        setKind(k);
        if (k === 'text') setText(await readText(b));
        else if (k !== 'none') {
          const typed = new Blob([b], {
            type: k === 'audio' || k === 'video' ? attachment.contentType || MIME[k] : MIME[k],
          });
          objUrl = URL.createObjectURL(typed);
          setView(objUrl);
        }
      } catch (e) {
        if (alive) setError((e as Error).message);
      }
    })();
    return () => {
      alive = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, attachment.filename, attachment.contentType]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  const [opening, setOpening] = useState(false);
  const canOpen = LOCAL_OPEN.test(attachment.filename);
  const program = programName(attachment.filename);

  async function openInProgram() {
    setOpening(true);
    try {
      const res = await fetch(`${url}/open`, { method: 'POST', credentials: 'same-origin' });
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? 'Não foi possível abrir o anexo.');
      toast(`A abrir ${attachment.filename} no ${program}…`);
    } catch (e) {
      toast((e as Error).message, false);
    } finally {
      setOpening(false);
    }
  }

  async function save() {
    setSaving(true);
    try {
      const ok = await saveFileAs(attachment.filename, async () => blob ?? (await fetchBlob(url)));
      if (ok) toast(`Guardado: ${attachment.filename}`);
    } catch (e) {
      toast((e as Error).message || 'Não foi possível guardar o anexo.', false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="viewer"
      role="dialog"
      aria-label={`Anexo ${attachment.filename}`}
      onClick={onClose}
    >
      <div className="viewer-bar" onClick={(e) => e.stopPropagation()}>
        <span className="viewer-name">📎 {attachment.filename}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          {canOpen && (
            <button
              className="btn btn-forward"
              disabled={opening}
              onClick={() => void openInProgram()}
            >
              {opening ? 'A abrir…' : `📄 Abrir no ${program}`}
            </button>
          )}
          <button
            className="btn btn-archive"
            disabled={saving || (!blob && !error)}
            onClick={() => void save()}
          >
            {saving ? 'A guardar…' : '💾 Guardar como…'}
          </button>
          <button className="btn btn-trash" onClick={onClose}>
            ✕ Fechar
          </button>
        </div>
      </div>
      <div className="att-view" onClick={(e) => e.stopPropagation()}>
        {error ? (
          <p className="att-view-msg">{error}</p>
        ) : !kind ? (
          <p className="att-view-msg">A abrir o anexo…</p>
        ) : kind === 'pdf' && view ? (
          <iframe className="att-view-frame" src={view} title={attachment.filename} />
        ) : kind === 'text' ? (
          <pre className="att-view-text">{text}</pre>
        ) : kind === 'audio' && view ? (
          <audio controls src={view} style={{ margin: 'auto', display: 'block' }} />
        ) : kind === 'video' && view ? (
          <video
            controls
            src={view}
            style={{ maxWidth: '100%', maxHeight: '100%', margin: 'auto', display: 'block' }}
          />
        ) : (
          <div className="att-view-msg">
            {canOpen ? (
              <p>
                Este ficheiro não pode ser mostrado dentro do e-Connecta.
                <br />
                Carregue em <strong>Abrir no {program}</strong> para o ver, ou em{' '}
                <strong>Guardar como…</strong> para o guardar numa pasta.
              </p>
            ) : (
              <p>
                Este tipo de ficheiro não pode ser mostrado aqui.
                <br />
                Carregue em <strong>Guardar como…</strong> para o guardar numa pasta.
              </p>
            )}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
              {canOpen && (
                <button
                  className="btn btn-forward"
                  disabled={opening}
                  onClick={() => void openInProgram()}
                >
                  {opening ? 'A abrir…' : `📄 Abrir no ${program}`}
                </button>
              )}
              <button
                className="btn btn-archive"
                disabled={saving || !blob}
                onClick={() => void save()}
              >
                💾 Guardar como…
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
