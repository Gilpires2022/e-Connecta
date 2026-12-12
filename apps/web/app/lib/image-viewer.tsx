'use client';

import { useCallback, useEffect } from 'react';
import { fetchBlob, saveFileAs } from './attachment-viewer';

export interface ViewerImage {
  src: string;
  name?: string;
  /** Endereço para descarregar (anexos). */
  download?: string;
}

/**
 * Visualizador de imagens em ecrã grande.
 * Setas ← → para passar de imagem, Esc para fechar.
 */
export function ImageViewer({
  images,
  index,
  onIndex,
  onClose,
}: {
  images: ViewerImage[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const img = images[index];
  const prev = useCallback(
    () => onIndex((index - 1 + images.length) % images.length),
    [index, images.length, onIndex],
  );
  const next = useCallback(
    () => onIndex((index + 1) % images.length),
    [index, images.length, onIndex],
  );

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'ArrowRight') next();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose, prev, next]);

  if (!img) return null;
  return (
    <div className="viewer" role="dialog" aria-label="Imagem" onClick={onClose}>
      <div className="viewer-bar" onClick={(e) => e.stopPropagation()}>
        <span className="viewer-name">
          {img.name ?? 'Imagem'}
          {images.length > 1 && (
            <span className="viewer-count">
              {' '}
              · {index + 1} de {images.length}
            </span>
          )}
        </span>
        <div style={{ display: 'flex', gap: 8 }}>
          {img.download && (
            <button
              className="btn btn-archive"
              onClick={() => {
                const url = img.download!;
                void saveFileAs(img.name ?? 'imagem', () => fetchBlob(url)).catch(() => {
                  window.location.href = url;
                });
              }}
            >
              💾 Guardar como…
            </button>
          )}
          <button className="btn btn-trash" onClick={onClose}>
            ✕ Fechar
          </button>
        </div>
      </div>
      {images.length > 1 && (
        <button
          className="viewer-nav left"
          aria-label="Imagem anterior"
          onClick={(e) => {
            e.stopPropagation();
            prev();
          }}
        >
          ‹
        </button>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="viewer-img"
        src={img.src}
        alt={img.name ?? ''}
        onClick={(e) => e.stopPropagation()}
      />
      {images.length > 1 && (
        <button
          className="viewer-nav right"
          aria-label="Imagem seguinte"
          onClick={(e) => {
            e.stopPropagation();
            next();
          }}
        >
          ›
        </button>
      )}
    </div>
  );
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp)$/i;

/** O anexo parece uma imagem (pelo tipo ou pelo nome)? */
export function looksLikeImage(a: { contentType: string; filename: string }) {
  return /^image\/(png|jpe?g|gif|webp|bmp)$/i.test(a.contentType) || IMAGE_EXT.test(a.filename);
}
