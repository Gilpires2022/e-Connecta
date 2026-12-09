import { api } from './api';

/**
 * "Copiar" mensagens da lista e "Colar" numa mensagem nova (entram como anexos .eml).
 * Guarda-se a lista no navegador; o texto vai também para a área de transferência,
 * para poder ser colado noutro programa (Word, bloco de notas…).
 */

const KEY = 'econnecta.copiedMails';

export interface CopiedMails {
  ids: string[];
  /** Texto posto na área de transferência (serve para reconhecer o Ctrl+V). */
  text: string;
}

export interface MailUpload {
  id: string;
  filename: string;
  size: number;
}

export function setCopiedMails(c: CopiedMails) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    // navegador sem espaço: ignora
  }
}

export function getCopiedMails(): CopiedMails | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as CopiedMails | null;
    return v && Array.isArray(v.ids) && v.ids.length ? v : null;
  } catch {
    return null;
  }
}

/** Converte as mensagens em ficheiros .eml prontos a anexar. */
export async function mailsAsUploads(ids: string[]): Promise<MailUpload[]> {
  const r = await api<{ uploads: MailUpload[] }>('/mail/messages-as-attachments', { ids });
  return r.uploads;
}

/** Texto simples das mensagens copiadas (para colar fora do e-Connecta). */
export function copiedText(list: { subject: string; from: string; date: string }[]): string {
  return [
    `e-Connecta: ${list.length} ${list.length === 1 ? 'mensagem copiada' : 'mensagens copiadas'}`,
    ...list.map((m) => `• ${m.date} · ${m.from} · ${m.subject || '(sem assunto)'}`),
  ].join('\n');
}
