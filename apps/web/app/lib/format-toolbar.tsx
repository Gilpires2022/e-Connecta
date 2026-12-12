'use client';

import { CSSProperties, MouseEvent, RefObject, useEffect, useRef, useState } from 'react';

/**
 * Barra de formatação do editor de mensagens (negrito, itálico, listas, cor, tamanho, links…).
 * Usa os comandos de edição do próprio navegador; o resultado é HTML simples que o servidor
 * limpa (só deixa passar estilos seguros) antes de enviar pelas contas Hotmail, Gmail e Grupo Lampreia.
 */

const SIZES = [
  { label: 'Pequeno', px: '12px' },
  { label: 'Normal', px: '14px' },
  { label: 'Grande', px: '18px' },
  { label: 'Muito grande', px: '24px' },
];

const FONTS = [
  { label: 'Calibri', css: 'Calibri, Arial, sans-serif' },
  { label: 'Arial', css: 'Arial, Helvetica, sans-serif' },
  { label: 'Verdana', css: 'Verdana, Geneva, sans-serif' },
  { label: 'Georgia', css: 'Georgia, serif' },
  { label: 'Times New Roman', css: "'Times New Roman', Times, serif" },
  { label: 'Courier New', css: "'Courier New', Courier, monospace" },
];

const TEXT_COLORS = [
  '#000000',
  '#444444',
  '#888888',
  '#c00000',
  '#e36c09',
  '#b8860b',
  '#008000',
  '#007f7f',
  '#0050b3',
  '#1f3864',
  '#7030a0',
  '#c71585',
];
const HIGHLIGHTS = ['#ffff00', '#00ff00', '#00ffff', '#ff99cc', '#ffc000', '#d9d9d9'];

type Pop = null | 'color' | 'highlight' | 'link';

const STATES = [
  'bold',
  'italic',
  'underline',
  'strikeThrough',
  'insertUnorderedList',
  'insertOrderedList',
  'justifyLeft',
  'justifyCenter',
  'justifyRight',
] as const;

interface Ctx {
  active: Record<string, boolean>;
  exec: (cmd: string, value?: string, css?: boolean) => void;
  closePop: () => void;
}

const keep = (e: MouseEvent) => e.preventDefault(); // não tira o cursor do texto

function Btn({
  ctx,
  cmd,
  label,
  title,
  style,
  onClick,
}: {
  ctx: Ctx;
  cmd?: string;
  label: string;
  title: string;
  style?: CSSProperties;
  onClick?: () => void;
}) {
  const on = !!(cmd && ctx.active[cmd]);
  return (
    <button
      type="button"
      className={`fmt-btn${on ? ' on' : ''}`}
      title={title}
      aria-label={title}
      aria-pressed={cmd ? on : undefined}
      onMouseDown={keep}
      onClick={() => {
        ctx.closePop();
        if (onClick) onClick();
        else if (cmd) ctx.exec(cmd, undefined, cmd.startsWith('justify'));
      }}
      style={style}
    >
      {label}
    </button>
  );
}

export function FormatToolbar({ editor }: { editor: RefObject<HTMLDivElement | null> }) {
  const saved = useRef<Range | null>(null);
  const [active, setActive] = useState<Record<string, boolean>>({});
  const [pop, setPop] = useState<Pop>(null);
  const [linkUrl, setLinkUrl] = useState('');
  const [size, setSize] = useState('');
  const [font, setFont] = useState('');

  // Guarda a posição do cursor no texto (as listas de escolha tiram o foco do editor)
  // e mostra que botões estão ligados no sítio onde o cursor está.
  useEffect(() => {
    function onSel() {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || !editor.current) return;
      const r = sel.getRangeAt(0);
      if (!editor.current.contains(r.commonAncestorContainer)) return;
      saved.current = r.cloneRange();
      const st: Record<string, boolean> = {};
      for (const c of STATES) {
        try {
          st[c] = document.queryCommandState(c);
        } catch {
          st[c] = false;
        }
      }
      setActive(st);
    }
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, [editor]);

  function restore() {
    const el = editor.current;
    const sel = window.getSelection();
    if (!el || !sel) return;
    el.focus();
    if (saved.current && el.contains(saved.current.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(saved.current);
    }
  }

  function exec(cmd: string, value?: string, css = false) {
    restore();
    document.execCommand('styleWithCSS', false, css ? 'true' : 'false');
    document.execCommand(cmd, false, value);
    document.execCommand('styleWithCSS', false, 'false');
    editor.current?.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /** Troca os <font> que o navegador cria por <span style="…"> (é o que os programas de e-mail entendem melhor). */
  function wrapWithStyle(
    cmd: 'fontSize' | 'fontName',
    prop: 'font-size' | 'font-family',
    css: string,
  ) {
    const el = editor.current;
    if (!el) return;
    const marker = cmd === 'fontSize' ? '7' : '__connecta__';
    exec(cmd, marker);
    const attr = cmd === 'fontSize' ? 'size' : 'face';
    el.querySelectorAll(`font[${attr}="${marker}"]`).forEach((f) => {
      const span = document.createElement('span');
      span.style.setProperty(prop, css);
      // O novo tamanho/letra manda no texto escolhido.
      f.querySelectorAll<HTMLElement>('[style]').forEach((c) => c.style.removeProperty(prop));
      while (f.firstChild) span.appendChild(f.firstChild);
      f.replaceWith(span);
    });
  }

  const ctx = { active, exec, closePop: () => setPop(null) };

  function openLink() {
    restore();
    const sel = window.getSelection();
    const a = sel?.anchorNode
      ? (sel.anchorNode.nodeType === 1
          ? (sel.anchorNode as Element)
          : sel.anchorNode.parentElement
        )?.closest('a')
      : null;
    setLinkUrl(a?.getAttribute('href') ?? '');
    setPop(pop === 'link' ? null : 'link');
  }

  function applyLink() {
    let url = linkUrl.trim();
    if (!url) return setPop(null);
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(url)) url = `mailto:${url}`;
    else if (!/^(https?:|mailto:)/i.test(url)) url = `https://${url}`;
    restore();
    const sel = window.getSelection();
    if (sel && sel.isCollapsed) {
      // Nada selecionado: escreve o próprio endereço como link.
      const text = url.replace(/^mailto:/i, '');
      exec(
        'insertHTML',
        `<a href="${url.replace(/"/g, '&quot;')}">${text.replace(/</g, '&lt;')}</a>&nbsp;`,
      );
    } else exec('createLink', url);
    setPop(null);
  }

  return (
    <div className="fmt-bar" role="toolbar" aria-label="Formatação do texto">
      <div className="fmt-group">
        <Btn ctx={ctx} label="↶" title="Desfazer (Ctrl+Z)" onClick={() => exec('undo')} />
        <Btn ctx={ctx} label="↷" title="Refazer (Ctrl+Y)" onClick={() => exec('redo')} />
      </div>

      <div className="fmt-group">
        <select
          className="fmt-select"
          title="Tipo de letra"
          aria-label="Tipo de letra"
          value={font}
          onMouseDown={() => setPop(null)}
          onChange={(e) => {
            const f = FONTS.find((x) => x.label === e.target.value);
            if (f) wrapWithStyle('fontName', 'font-family', f.css);
            setFont('');
          }}
        >
          <option value="">Letra</option>
          {FONTS.map((f) => (
            <option key={f.label} value={f.label} style={{ fontFamily: f.css }}>
              {f.label}
            </option>
          ))}
        </select>
        <select
          className="fmt-select"
          title="Tamanho da letra"
          aria-label="Tamanho da letra"
          value={size}
          onMouseDown={() => setPop(null)}
          onChange={(e) => {
            const s = SIZES.find((x) => x.label === e.target.value);
            if (s) wrapWithStyle('fontSize', 'font-size', s.px);
            setSize('');
          }}
        >
          <option value="">Tamanho</option>
          {SIZES.map((s) => (
            <option key={s.label} value={s.label}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      <div className="fmt-group">
        <Btn ctx={ctx} cmd="bold" label="N" title="Negrito (Ctrl+B)" style={{ fontWeight: 700 }} />
        <Btn
          ctx={ctx}
          cmd="italic"
          label="I"
          title="Itálico (Ctrl+I)"
          style={{ fontStyle: 'italic', fontFamily: 'Georgia, serif' }}
        />
        <Btn
          ctx={ctx}
          cmd="underline"
          label="S"
          title="Sublinhado (Ctrl+U)"
          style={{ textDecoration: 'underline' }}
        />
        <Btn
          ctx={ctx}
          cmd="strikeThrough"
          label="R"
          title="Riscado"
          style={{ textDecoration: 'line-through' }}
        />
      </div>

      <div className="fmt-group fmt-pop-anchor">
        <Btn
          ctx={ctx}
          label="A"
          title="Cor da letra"
          style={{ borderBottom: '3px solid #c00000' }}
          onClick={() => setPop(pop === 'color' ? null : 'color')}
        />
        <Btn
          ctx={ctx}
          label="🖍"
          title="Realçar (marcador)"
          onClick={() => setPop(pop === 'highlight' ? null : 'highlight')}
        />
        {pop === 'color' && (
          <div className="fmt-pop" onMouseDown={keep}>
            <div className="fmt-swatches">
              {TEXT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="fmt-swatch"
                  style={{ background: c }}
                  title={c}
                  aria-label={`Cor ${c}`}
                  onClick={() => {
                    exec('foreColor', c, true);
                    setPop(null);
                  }}
                />
              ))}
            </div>
          </div>
        )}
        {pop === 'highlight' && (
          <div className="fmt-pop" onMouseDown={keep}>
            <div className="fmt-swatches">
              {HIGHLIGHTS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="fmt-swatch"
                  style={{ background: c }}
                  title={c}
                  aria-label={`Realce ${c}`}
                  onClick={() => {
                    exec('hiliteColor', c, true);
                    setPop(null);
                  }}
                />
              ))}
            </div>
            <button
              type="button"
              className="fmt-pop-link"
              onClick={() => {
                exec('hiliteColor', 'transparent', true);
                setPop(null);
              }}
            >
              Sem realce
            </button>
          </div>
        )}
      </div>

      <div className="fmt-group">
        <Btn ctx={ctx} cmd="insertUnorderedList" label="•≡" title="Lista com pontos" />
        <Btn ctx={ctx} cmd="insertOrderedList" label="1≡" title="Lista numerada" />
        <Btn ctx={ctx} label="⇤" title="Diminuir recuo" onClick={() => exec('outdent')} />
        <Btn ctx={ctx} label="⇥" title="Aumentar recuo" onClick={() => exec('indent')} />
      </div>

      <div className="fmt-group">
        <Btn ctx={ctx} cmd="justifyLeft" label="⯇" title="Alinhar à esquerda" />
        <Btn ctx={ctx} cmd="justifyCenter" label="≡" title="Centrar" />
        <Btn ctx={ctx} cmd="justifyRight" label="⯈" title="Alinhar à direita" />
      </div>

      <div className="fmt-group fmt-pop-anchor">
        <Btn ctx={ctx} label="🔗" title="Inserir link" onClick={openLink} />
        <Btn ctx={ctx} label="⛓̸" title="Tirar o link" onClick={() => exec('unlink')} />
        {pop === 'link' && (
          <div className="fmt-pop fmt-pop-wide">
            <label className="small" htmlFor="fmt-link">
              Endereço do link (site ou e-mail)
            </label>
            <input
              id="fmt-link"
              autoFocus
              value={linkUrl}
              placeholder="www.exemplo.pt"
              onChange={(e) => setLinkUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  applyLink();
                }
                if (e.key === 'Escape') setPop(null);
              }}
            />
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <button type="button" className="btn btn-send" onClick={applyLink}>
                Pôr link
              </button>
              <button type="button" className="btn btn-back" onClick={() => setPop(null)}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="fmt-group">
        <Btn
          ctx={ctx}
          label="⌫ Limpar"
          title="Limpar formatação do texto escolhido"
          onClick={() => {
            exec('removeFormat');
            exec('hiliteColor', 'transparent', true);
          }}
        />
      </div>
    </div>
  );
}
