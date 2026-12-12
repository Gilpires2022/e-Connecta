'use client';

import { ChangeEvent, useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { ACCOUNT_LABEL } from '../lib/composer';
import { Shell } from '../lib/shell';

interface Sig {
  id: string;
  name: string;
  text: string;
  images: { id: string; width: number }[];
  accounts: string[];
}

interface Account {
  id: string;
  address: string;
}

export default function AssinaturasPage() {
  return <Shell>{() => <Assinaturas />}</Shell>;
}

function Assinaturas() {
  const [sigs, setSigs] = useState<Sig[] | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const [s, a] = await Promise.all([
      api<Sig[]>('/signatures'),
      api<{ accounts: Account[] }>('/accounts'),
    ]);
    setSigs(s);
    setAccounts(a.accounts);
  }, []);

  useEffect(() => {
    load().catch((e) => setNotice({ ok: false, text: (e as Error).message }));
  }, [load]);

  async function add() {
    await api('/signatures', {
      name: 'Nova assinatura',
      text: 'Melhores cumprimentos,\n\nGilberto Pires',
    });
    await load();
  }

  if (!sigs) return <p>A carregar…</p>;
  return (
    <>
      <h1>Assinaturas</h1>
      <p className="lead">
        Cada conta usa uma assinatura por omissão, mas ao escrever pode escolher outra ou editá-la
        só para essa mensagem.
      </p>
      {notice && <div className={notice.ok ? 'success' : 'error'}>{notice.text}</div>}
      <div className="sig-list">
        {sigs.map((s) => (
          <SigEditor
            key={s.id}
            sig={s}
            accounts={accounts}
            onSaved={async (msg) => {
              setNotice({ ok: true, text: msg });
              await load();
            }}
            onError={(msg) => setNotice({ ok: false, text: msg })}
          />
        ))}
      </div>
      <button className="secondary" style={{ marginTop: 16 }} onClick={add}>
        + Nova assinatura
      </button>
    </>
  );
}

function SigEditor({
  sig,
  accounts,
  onSaved,
  onError,
}: {
  sig: Sig;
  accounts: Account[];
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [name, setName] = useState(sig.name);
  const [text, setText] = useState(sig.text);
  const [images, setImages] = useState(sig.images);
  const [using, setUsing] = useState<string[]>(sig.accounts);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      await api(`/signatures/${sig.id}`, { name, text, images, accounts: using }, 'PUT');
      onSaved(`Assinatura "${name}" guardada.`);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Apagar a assinatura "${sig.name}"?`)) return;
    try {
      await api(`/signatures/${sig.id}`, undefined, 'DELETE');
      onSaved(`Assinatura "${sig.name}" apagada.`);
    } catch (e) {
      onError((e as Error).message);
    }
  }

  async function addImage(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const fd = new FormData();
    fd.append('file', f, f.name);
    const res = await fetch('/api/signatures/images', {
      method: 'POST',
      body: fd,
      credentials: 'same-origin',
    });
    const data = await res.json();
    if (!res.ok) return onError(data?.message ?? 'Não foi possível carregar a imagem.');
    setImages((list) => [...list, { id: data.id, width: 120 }]);
  }

  function move(i: number, d: -1 | 1) {
    setImages((list) => {
      const next = [...list];
      const j = i + d;
      if (j < 0 || j >= next.length) return list;
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  }

  return (
    <div className="sig-card">
      <div className="sig-card-grid">
        <div>
          <label htmlFor={`n-${sig.id}`}>Nome</label>
          <input id={`n-${sig.id}`} value={name} onChange={(e) => setName(e.target.value)} />
          <label htmlFor={`t-${sig.id}`}>Texto</label>
          <textarea
            id={`t-${sig.id}`}
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />

          <label>Logótipos</label>
          <div className="sig-images">
            {images.map((img, i) => (
              <div key={img.id} className="sig-image">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/signatures/images/${img.id}`}
                  width={Math.min(img.width, 160)}
                  alt=""
                />
                <div className="sig-image-ctrl">
                  <span className="muted small">Largura</span>
                  <input
                    type="number"
                    min={20}
                    max={400}
                    value={img.width}
                    onChange={(e) =>
                      setImages((l) =>
                        l.map((x) =>
                          x.id === img.id ? { ...x, width: Number(e.target.value) } : x,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => move(i, -1)}
                    aria-label="Mover para a esquerda"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => move(i, 1)}
                    aria-label="Mover para a direita"
                  >
                    →
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setImages((l) => l.filter((x) => x.id !== img.id))}
                  >
                    Retirar
                  </button>
                </div>
              </div>
            ))}
            <label className="file-btn">
              + Adicionar imagem
              <input
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                hidden
                onChange={addImage}
              />
            </label>
          </div>

          <label>Usar por omissão nas contas</label>
          <div className="sig-accounts">
            {accounts.map((a) => (
              <label key={a.id} className="check">
                <input
                  type="checkbox"
                  checked={using.includes(a.address)}
                  onChange={(e) =>
                    setUsing((u) =>
                      e.target.checked ? [...u, a.address] : u.filter((x) => x !== a.address),
                    )
                  }
                />
                {ACCOUNT_LABEL[a.address] ?? a.address}
              </label>
            ))}
          </div>
        </div>

        <div>
          <label>Pré-visualização</label>
          <div className="sig-preview">
            <div style={{ whiteSpace: 'pre-wrap' }}>{text}</div>
            {images.length > 0 && (
              <div className="sig-logos">
                {images.map((i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={i.id} src={`/api/signatures/images/${i.id}`} width={i.width} alt="" />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        <button className="small-primary" onClick={save} disabled={busy}>
          {busy ? 'A guardar…' : 'Guardar'}
        </button>
        <button className="secondary" onClick={remove}>
          Apagar
        </button>
      </div>
    </div>
  );
}
