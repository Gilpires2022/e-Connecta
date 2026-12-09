'use client';

import {
  ClipboardEvent,
  DragEvent,
  forwardRef,
  MouseEvent as ReactMouseEvent,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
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

/** Imagem do editor → PNG (o único formato de imagem que a área de transferência aceita). */
async function imageAsPng(img: HTMLImageElement): Promise<Blob> {
  const res = await fetch(img.src, { credentials: 'same-origin' });
  const blob = await res.blob();
  if (blob.type === 'image/png') return blob;
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext('2d')!.drawImage(bmp, 0, 0);
  return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('png'))), 'image/png'));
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
    /** Chamado sempre que o texto muda. */
    onInput?: () => void;
    /** Texto colado: devolve true se já foi tratado (ex.: e-mails copiados na lista). */
    onPasteText?: (text: string) => boolean;
  }
>(
  function BodyEditor({ onError, onBusy, onFiles, initialHtml, onInput, onPasteText }, ref) {
    const el = useRef<HTMLDivElement>(null);

    // Mostra o texto do rascunho uma única vez, ao abrir.
    useEffect(() => {
      if (el.current && initialHtml) el.current.innerHTML = initialHtml;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const [busy, setBusy] = useState(0);
    /** Menu do botão direito sobre uma imagem: Cortar / Copiar / Colar / Apagar. */
    const [menu, setMenu] = useState<{ x: number; y: number; img: HTMLImageElement } | null>(null);

    // Fecha o menu ao clicar fora, ao carregar em Esc ou ao deslocar a página.
    useEffect(() => {
      if (!menu) return;
      const close = () => setMenu(null);
      const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
      window.addEventListener('mousedown', close);
      window.addEventListener('scroll', close, true);
      window.addEventListener('resize', close);
      window.addEventListener('keydown', key);
      return () => {
        window.removeEventListener('mousedown', close);
        window.removeEventListener('scroll', close, true);
        window.removeEventListener('resize', close);
        window.removeEventListener('keydown', key);
      };
    }, [menu]);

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
      if (text && onPasteText?.(text)) return;
      if (text) document.execCommand('insertText', false, text);
    }

    function onContextMenu(e: ReactMouseEvent<HTMLDivElement>) {
      const img = (e.target as HTMLElement).closest('img');
      if (!img || !el.current?.contains(img)) return; // no texto fica o menu normal do navegador
      e.preventDefault();
      setMenu({ x: Math.min(e.clientX, window.innerWidth - 190), y: Math.min(e.clientY, window.innerHeight - 170), img });
    }

    /** Seleciona a imagem (para Cortar/Apagar poderem ser desfeitos com Ctrl+Z). */
    function selectImage(img: HTMLImageElement) {
      const sel = window.getSelection();
      if (!sel) return;
      el.current?.focus();
      const r = document.createRange();
      r.selectNode(img);
      sel.removeAllRanges();
      sel.addRange(r);
    }

    function caretAfter(img: HTMLImageElement) {
      const sel = window.getSelection();
      if (!sel) return;
      el.current?.focus();
      const r = document.createRange();
      r.setStartAfter(img);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
    }

    async function copyImage(img: HTMLImageElement): Promise<boolean> {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': imageAsPng(img) })]);
        return true;
      } catch {
        onError('Não foi possível copiar a imagem. Tente de novo.');
        return false;
      }
    }

    async function menuAction(action: 'cut' | 'copy' | 'paste' | 'delete') {
      if (!menu) return;
      const { img } = menu;
      setMenu(null);
      if (action === 'copy') {
        await copyImage(img);
      } else if (action === 'cut') {
        if (await copyImage(img)) {
          selectImage(img);
          document.execCommand('delete');
        }
      } else if (action === 'delete') {
        selectImage(img);
        document.execCommand('delete');
      } else {
        // Colar logo a seguir à imagem.
        caretAfter(img);
        try {
          const items = await navigator.clipboard.read();
          for (const it of items) {
            const type = it.types.find((t) => IMAGE_TYPES.includes(t));
            if (type) {
              const blob = await it.getType(type);
              caretAfter(img);
              await insertImages([new File([blob], `imagem-colada.${type.split('/')[1]}`, { type })]);
              return;
            }
          }
          for (const it of items) {
            if (it.types.includes('text/plain')) {
              const text = await (await it.getType('text/plain')).text();
              caretAfter(img);
              if (text) document.execCommand('insertText', false, text);
              return;
            }
          }
          onError('Não há nada copiado para colar.');
        } catch {
          onError('O navegador não deixou colar por aqui. Clique ao lado da imagem e carregue em Ctrl+V.');
        }
      }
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
          onContextMenu={onContextMenu}
          onInput={() => onInput?.()}
        />
        {menu && (
          <div
            className="img-menu"
            role="menu"
            style={{ left: menu.x, top: menu.y }}
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
          >
            <button type="button" role="menuitem" onClick={() => void menuAction('cut')}>
              ✂ Cortar <span>Ctrl+X</span>
            </button>
            <button type="button" role="menuitem" onClick={() => void menuAction('copy')}>
              ⧉ Copiar <span>Ctrl+C</span>
            </button>
            <button type="button" role="menuitem" onClick={() => void menuAction('paste')}>
              📋 Colar <span>Ctrl+V</span>
            </button>
            <button type="button" role="menuitem" onClick={() => void menuAction('delete')}>
              🗑 Apagar imagem <span>Del</span>
            </button>
          </div>
        )}
        {busy > 0 && <div className="muted small">A colocar a imagem…</div>}
      </div>
    );
  },
);
