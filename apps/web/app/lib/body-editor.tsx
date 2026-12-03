'use client';

import { ClipboardEvent, DragEvent, forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { FormatToolbar } from './format-toolbar';

export interface BodyEditorHandle {
  /** HTML do corpo (imagens coladas como <img data-upload-id="…">). */
  getHtml: () => string;
  /** Há texto ou imagens? */
  isEmpty: () => boolean;
}

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const MAX_IMAGE = 10 * 1024 * 1024;

async function uploadImage(file: File): Promise<string> {
  const fd = new FormData();
  const ext = file.type.split('/')[1] === 'jpeg' ? 'jpg' : file.type.split('/')[1];
  const name = file.name && file.name !== 'image.png' ? file.name : `imagem-colada.${ext}`;
  fd.append('file', file, name);
  const res = await fetch('/api/mail/uploads', { method: 'POST', body: fd, credentials: 'same-origin' });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.message ?? 'Não foi possível carregar a imagem.');
  return data.id as string;
}

/**
 * Corpo da mensagem: aceita texto e imagens coladas (Ctrl+V de um print screen) ou arrastadas.
 * Texto colado de outros sítios entra sem formatação (assim nada de fora é carregado).
 */
export const BodyEditor = forwardRef<
  BodyEditorHandle,
  {
    onError: (msg: string) => void;
    onBusy: (n: number) => void;
    onFiles?: (files: File[]) => void;
    /** Texto já escrito (ex.: rascunho). */
    initialHtml?: string;
  }
>(
  function BodyEditor({ onError, onBusy, onFiles, initialHtml }, ref) {
    const el = useRef<HTMLDivElement>(null);

    // Mostra o texto do rascunho uma única vez, ao abrir.
    useEffect(() => {
      if (el.current && initialHtml) el.current.innerHTML = initialHtml;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const [busy, setBusy] = useState(0);

    useImperativeHandle(ref, () => ({
      getHtml: () => el.current?.innerHTML ?? '',
      isEmpty: () => !el.current || (!el.current.innerText.trim() && !el.current.querySelector('img')),
    }));

    function track(delta: number) {
      setBusy((n) => {
        const v = n + delta;
        onBusy(v);
        return v;
      });
    }

    /** Posição do cursor no momento em que a imagem foi colada (o carregamento demora um pouco). */
    function saveCaret(): Range | null {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || !el.current) return null;
      const r = sel.getRangeAt(0);
      return el.current.contains(r.startContainer) ? r.cloneRange() : null;
    }

    function restoreCaret(r: Range | null) {
      const sel = window.getSelection();
      if (!el.current || !sel) return;
      el.current.focus();
      sel.removeAllRanges();
      if (r) sel.addRange(r);
      else {
        // Sem posição guardada: coloca no fim.
        const end = document.createRange();
        end.selectNodeContents(el.current);
        end.collapse(false);
        sel.addRange(end);
      }
    }

    async function insertImages(files: File[]) {
      let caret = saveCaret();
      for (const f of files) {
        if (!IMAGE_TYPES.includes(f.type)) continue;
        if (f.size > MAX_IMAGE) {
          onError('A imagem tem mais de 10 MB.');
          continue;
        }
        track(1);
        try {
          const id = await uploadImage(f);
          restoreCaret(caret);
          document.execCommand(
            'insertHTML',
            false,
            `<img src="/api/mail/uploads/${id}" data-upload-id="${id}" alt="" style="max-width:100%;height:auto"><br>`,
          );
          caret = saveCaret();
        } catch (e) {
          onError((e as Error).message);
        } finally {
          track(-1);
        }
      }
    }

    function onPaste(e: ClipboardEvent<HTMLDivElement>) {
      const files = Array.from(e.clipboardData.files).filter((f) => IMAGE_TYPES.includes(f.type));
      e.preventDefault();
      if (files.length) {
        void insertImages(files);
        return;
      }
      // Só texto simples (sem formatação nem imagens de fora).
      const text = e.clipboardData.getData('text/plain');
      if (text) document.execCommand('insertText', false, text);
    }

    function onDrop(e: DragEvent<HTMLDivElement>) {
      const all = Array.from(e.dataTransfer.files);
      if (!all.length) return;
      e.preventDefault();
      // Imagens entram no texto; documentos (PDF, Word, Excel…) ficam como anexos.
      const images = all.filter((f) => IMAGE_TYPES.includes(f.type));
      const docs = all.filter((f) => !IMAGE_TYPES.includes(f.type));
      if (images.length) void insertImages(images);
      if (docs.length) onFiles?.(docs);
    }

    return (
      <div className="body-editor-wrap">
        <FormatToolbar editor={el} />
        <div
          ref={el}
          className="body-editor"
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Mensagem"
          data-placeholder="Escreva aqui a sua mensagem… (pode colar imagens com Ctrl+V)"
          onPaste={onPaste}
          onDrop={onDrop}
          onDragOver={(e) => e.preventDefault()}
        />
        {busy > 0 && <div className="muted small">A colocar a imagem…</div>}
      </div>
    );
  },
);
