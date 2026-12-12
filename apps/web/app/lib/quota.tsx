'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

interface Alert {
  accountId: string;
  address: string;
  percent: number;
  limitPercent: number;
  target: number;
  phase: 'ok' | 'exporting' | 'ready' | 'cleaning' | 'error';
  message: string | null;
  exported: { novos: number; erros: number } | null;
  suggestion: { corte: string; mensagens: number; bytes: number; depois: number } | null;
  lastClean: { at: string; apagadas: number; bytes: number; percentDepois: number | null } | null;
}

const mb = (b: number) => `${Math.round(b / 1048576)} MB`;
const dia = (s: string) => {
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
};

/** Aviso de caixa quase cheia (aos 70%), com o botão para apagar do servidor o que já está guardado. */
export function QuotaAlerts() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [working, setWorking] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setAlerts(await api<Alert[]>('/mail/quota'));
    } catch {
      /* sem aviso */
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 5 * 60_000);
    return () => clearInterval(t);
  }, [load]);

  async function clean(a: Alert) {
    if (!a.suggestion) return;
    const ok = window.confirm(
      `Apagar do servidor as ${a.suggestion.mensagens} mensagens anteriores a ${dia(a.suggestion.corte)}?\n\n` +
        'Estão todas guardadas no OneDrive (pastas "Enviados para" e "Recebidos de").',
    );
    if (!ok) return;
    setWorking(a.accountId);
    setError(null);
    try {
      const r = await api<Alert>(`/mail/quota/${a.accountId}/clean`, { corte: a.suggestion.corte });
      if (r.phase === 'error') setError(r.message ?? 'Não foi possível apagar.');
      else
        setDone(
          `Feito: ${r.lastClean?.apagadas ?? 0} mensagens apagadas do servidor` +
            (r.lastClean?.percentDepois != null
              ? `. A caixa está agora a ${r.lastClean.percentDepois}%.`
              : '.'),
        );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(null);
      void load();
    }
  }

  async function later(a: Alert) {
    await api(`/mail/quota/${a.accountId}/later`, {}).catch(() => undefined);
    void load();
  }

  if (!alerts.length && !done) return null;
  return (
    <div className="quota-alerts">
      {done && (
        <div className="quota-card quota-done" onClick={() => setDone(null)}>
          ✓ {done}
        </div>
      )}
      {alerts.map((a) => (
        <div key={a.accountId} className="quota-card">
          <strong>Caixa quase cheia</strong>
          <div className="small">
            {a.address} está a <b>{a.percent}%</b>.
          </div>
          {a.phase === 'exporting' && (
            <div className="small">A guardar as mensagens no OneDrive…</div>
          )}
          {a.phase === 'cleaning' && <div className="small">A apagar do servidor…</div>}
          {a.phase === 'ready' && a.suggestion && (
            <>
              <div className="small">
                Já guardei tudo no OneDrive, por pessoa. Posso apagar do servidor as{' '}
                {a.suggestion.mensagens} mensagens anteriores a {dia(a.suggestion.corte)} (
                {mb(a.suggestion.bytes)}). A caixa desce para cerca de {a.suggestion.depois}%.
              </div>
              <div className="quota-buttons">
                <button
                  className="small-primary"
                  disabled={working === a.accountId}
                  onClick={() => clean(a)}
                >
                  {working === a.accountId ? 'A apagar…' : 'Apagar do servidor'}
                </button>
                <button
                  className="secondary"
                  disabled={working === a.accountId}
                  onClick={() => later(a)}
                >
                  Agora não
                </button>
              </div>
            </>
          )}
          {a.phase === 'error' && (
            <div className="small">{a.message ?? 'Volto a tentar mais tarde.'}</div>
          )}
        </div>
      ))}
      {error && <div className="quota-card quota-error">{error}</div>}
    </div>
  );
}
