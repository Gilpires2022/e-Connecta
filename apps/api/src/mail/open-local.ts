import { BadRequestException } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * "Abrir no Word / Excel": grava o anexo numa pasta temporária do computador e abre-o
 * com o programa que o Windows usa para esse tipo de ficheiro (Word, Excel, PowerPoint…).
 * Só para documentos: programas, scripts e atalhos nunca são abertos.
 */

/** Tipos que se podem abrir diretamente. */
const ALLOWED = /\.(docx?|dotx|rtf|odt|xlsx?|xltx|csv|ods|pptx?|ppsx|odp|pdf|txt)$/i;
/** Com macros: abrem, mas o Office mostra o aviso de segurança (o e-Connecta nunca as executa). */
const MACROS = /\.(docm|xlsm|pptm)$/i;

const BASE = join(tmpdir(), 'e-Connecta', 'Anexos abertos');
/** As cópias abertas são apagadas ao fim de 7 dias. */
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

export function canOpenLocally(filename: string): boolean {
  return ALLOWED.test(filename) || MACROS.test(filename);
}

function safeName(name: string): string {
  const clean = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 150);
  return clean || 'anexo';
}

async function cleanup() {
  try {
    const now = Date.now();
    for (const d of await readdir(BASE)) {
      const p = join(BASE, d);
      const s = await stat(p);
      if (now - s.mtimeMs > KEEP_MS) await rm(p, { recursive: true, force: true });
    }
  } catch {
    // pasta ainda não existe
  }
}

export async function openLocally(filename: string, data: Buffer): Promise<void> {
  if (process.platform !== 'win32') throw new BadRequestException('Só disponível no Windows.');
  if (!canOpenLocally(filename)) {
    throw new BadRequestException(
      'Este tipo de ficheiro não pode ser aberto daqui. Use "Guardar como…".',
    );
  }
  void cleanup();
  const dir = join(BASE, randomBytes(6).toString('hex'));
  await mkdir(dir, { recursive: true });
  const file = join(dir, safeName(filename));
  await writeFile(file, data);
  // O Explorador abre o ficheiro com o programa associado (como um duplo clique).
  execFile('explorer.exe', [file], () => undefined);
}
