import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const container = process.env.BACKUP_CONTAINER ?? 'connecta-postgres-1';
const dbUser = process.env.BACKUP_DB_USER ?? 'connecta';
const dbName = process.env.BACKUP_DB_NAME ?? 'connecta';
const dir = process.env.BACKUP_DIR ?? 'C:\\dev\\backups';
const keep = Number(process.env.BACKUP_KEEP || 14);

const run = (args) => execFileSync('docker', args, { encoding: 'utf8' });

const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const tmp = '/tmp/connecta-backup.dump';
const file = join(dir, `connecta-${stamp}.dump`);

mkdirSync(dir, { recursive: true });

try {
  run(['exec', container, 'pg_dump', '-U', dbUser, '-Fc', '-f', tmp, dbName]);
  run(['cp', `${container}:${tmp}`, file]);

  // Verifica que o dump é legível; senão, descarta
  const toc = run(['exec', container, 'pg_restore', '-l', tmp]);
  if (!toc.includes('TOC Entries')) throw new Error('dump ilegível');

  const mb = (statSync(file).size / 1024 / 1024).toFixed(0);
  console.log(`Backup criado: ${file} (${mb} MB)`);
} catch (e) {
  rmSync(file, { force: true });
  console.error(`Backup falhou: ${e.message}`);
  process.exit(1);
} finally {
  try {
    run(['exec', container, 'rm', '-f', tmp]);
  } catch {}
}

// Retenção: mantém só as últimas N cópias
readdirSync(dir)
  .filter((f) => /^connecta-.*\.dump$/.test(f))
  .sort()
  .slice(0, -keep)
  .forEach((f) => {
    rmSync(join(dir, f));
    console.log(`Removido: ${f}`);
  });
