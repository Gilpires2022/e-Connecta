import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const container = process.env.BACKUP_CONTAINER ?? 'connecta-postgres-1';
const dbUser = process.env.BACKUP_DB_USER ?? 'connecta';
const dbName = process.env.BACKUP_DB_NAME ?? 'connecta';
const dir = process.env.BACKUP_DIR ?? 'C:\\dev\\backups';

// Só bases com este prefixo podem ser criadas ou apagadas por este script.
const PREFIX = 'connecta_restore_test_';
const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
const tmpDb = `${PREFIX}${stamp}`;
const tmpFile = '/tmp/connecta-restore-test.dump';

const run = (args) =>
  execFileSync('docker', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

// readOnly: a base real só é lida (a sessão recusa qualquer escrita).
const sql = (db, query, readOnly = false) =>
  run([
    'exec',
    ...(readOnly ? ['-e', 'PGOPTIONS=-c default_transaction_read_only=on'] : []),
    container,
    'psql',
    '-U',
    dbUser,
    '-d',
    db,
    '-v',
    'ON_ERROR_STOP=1',
    '-tA',
    '-F',
    '|',
    '-c',
    query,
  ]).trim();

function dropTemp(name) {
  if (!name.startsWith(PREFIX) || name === dbName) {
    throw new Error(`Recusei apagar "${name}": não é uma base temporária.`);
  }
  run(['exec', container, 'dropdb', '-U', dbUser, '--if-exists', '--force', name]);
}

function latestDump() {
  if (process.argv[2]) return process.argv[2];
  const files = readdirSync(dir)
    .filter((f) => /^connecta-.*\.dump$/.test(f))
    .map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  if (!files.length) throw new Error(`Não há dumps em ${dir}`);
  return join(dir, files[0].f);
}

// Contagem exata de linhas por tabela, numa só consulta.
const COUNTS = `SELECT table_name, (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1`;
const counts = (db, readOnly) =>
  new Map(
    sql(db, COUNTS, readOnly)
      .split('\n')
      .filter(Boolean)
      .map((l) => {
        const [t, n] = l.split('|');
        return [t, Number(n)];
      }),
  );

let ok = false;
try {
  const dump = latestDump();
  const st = statSync(dump);
  console.log(
    `Dump: ${dump} (${(st.size / 1024 / 1024).toFixed(0)} MB, de ${st.mtime.toLocaleString('pt-PT')})`,
  );

  // Restos de uma execução interrompida (Ctrl+C) são apagados primeiro.
  sql('postgres', `SELECT datname FROM pg_database WHERE datname LIKE '${PREFIX}%'`)
    .split('\n')
    .filter(Boolean)
    .forEach((d) => {
      console.log(`A apagar resto de execução anterior: ${d}`);
      dropTemp(d);
    });

  console.log(`A restaurar para a base temporária ${tmpDb} (pode demorar 1 a 3 min)...`);
  run(['cp', dump, `${container}:${tmpFile}`]);
  run(['exec', container, 'createdb', '-U', dbUser, tmpDb]);
  run([
    'exec',
    container,
    'pg_restore',
    '-U',
    dbUser,
    '-d',
    tmpDb,
    '--no-owner',
    '--no-privileges',
    tmpFile,
  ]);

  const rest = counts(tmpDb, false);
  const live = counts(dbName, true);
  const missing = [...live.keys()].filter((t) => !rest.has(t));
  if (!rest.size) throw new Error('O restauro não criou nenhuma tabela.');
  if (missing.length) throw new Error(`Tabelas em falta no restauro: ${missing.join(', ')}`);

  console.log(`\n${'Tabela'.padEnd(30)}${'Restaurado'.padStart(12)}${'Atual'.padStart(12)}`);
  let total = 0;
  for (const [t, n] of rest) {
    total += n;
    console.log(
      `${t.padEnd(30)}${String(n).padStart(12)}${String(live.get(t) ?? '-').padStart(12)}`,
    );
  }
  if (total === 0) throw new Error('Restauro sem nenhuma linha: dump vazio?');

  console.log(`\nRestauro OK: ${rest.size} tabelas, ${total} linhas.`);
  ok = true;
} catch (e) {
  console.error(`Teste de restauro falhou: ${e.message}`);
} finally {
  // Corre sempre, mesmo que o restauro tenha falhado.
  try {
    dropTemp(tmpDb);
    run(['exec', container, 'rm', '-f', tmpFile]);
    console.log(`Base temporária ${tmpDb} apagada.`);
  } catch (e) {
    console.error(`ATENÇÃO: não consegui limpar ${tmpDb}: ${e.message}`);
    ok = false;
  }
}
process.exit(ok ? 0 : 1);
