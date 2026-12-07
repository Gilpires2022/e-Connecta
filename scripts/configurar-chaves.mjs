// Ajuda a colocar as chaves do Google e da Microsoft no ficheiro .env local.
// Uso (na pasta C:\dev\connecta):  pnpm chaves
// As chaves ficam só neste computador; o .env nunca vai para o Git.
// Cada valor é guardado logo a seguir a ser colado (mesmo que a janela seja fechada a meio).
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const envPath = resolve(dirname(fileURLToPath(import.meta.url)), '..', '.env');

const KEYS = [
  ['GOOGLE_CLIENT_ID', 'ID do cliente do Google (termina em .apps.googleusercontent.com)'],
  ['GOOGLE_CLIENT_SECRET', 'Chave secreta do cliente do Google (começa por GOCSPX-)'],
  ['MICROSOFT_CLIENT_ID', 'ID da aplicação (cliente) da Microsoft'],
  ['MICROSOFT_CLIENT_SECRET', 'VALOR do segredo do cliente da Microsoft'],
];

function readEnv() {
  return readFileSync(envPath, 'utf8');
}

function current(key) {
  const m = readEnv().match(new RegExp(`^${key}=(.*)$`, 'm'));
  return m ? m[1].trim() : '';
}

function save(key, value) {
  let env = readEnv();
  env = new RegExp(`^${key}=.*$`, 'm').test(env)
    ? env.replace(new RegExp(`^${key}=.*$`, 'm'), () => `${key}=${value}`)
    : `${env.trimEnd()}\n${key}=${value}\n`;
  writeFileSync(envPath, env);
}

function problem(key, v) {
  if (key === 'GOOGLE_CLIENT_ID' && !v.endsWith('.apps.googleusercontent.com')) {
    return 'isto não parece um ID do Google (devia terminar em .apps.googleusercontent.com)';
  }
  if (key === 'GOOGLE_CLIENT_SECRET' && !v.startsWith('GOCSPX-')) {
    return 'isto não parece uma chave secreta do Google (devia começar por GOCSPX-)';
  }
  if (key === 'MICROSOFT_CLIENT_ID' && !/^[0-9a-f-]{36}$/i.test(v)) {
    return 'isto não parece um ID da Microsoft (formato xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)';
  }
  if (key === 'MICROSOFT_CLIENT_SECRET' && /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(v)) {
    return 'isto parece o "ID do segredo"; precisa do "Valor"';
  }
  return null;
}

function summary() {
  console.log('\nResumo:');
  for (const [key] of KEYS) console.log(`  ${key}: ${current(key) ? 'preenchido' : 'VAZIO'}`);
  console.log('\nDiga ao Claude "feito" para ele reiniciar o e-Connecta.\n');
}

console.log(`\nConfigurar chaves do e-Connecta (ficheiro: ${envPath})`);
console.log('Cole cada valor (botão direito do rato cola no terminal) e carregue Enter.');
console.log('Para manter o valor que já existe, carregue só Enter.\n');

const rl = createInterface({ input: process.stdin, output: process.stdout });
let i = 0;

function ask() {
  if (i >= KEYS.length) {
    rl.close();
    return;
  }
  const [key, label] = KEYS[i];
  rl.question(`${label} [${current(key) ? 'já preenchido' : 'vazio'}]:\n> `, (raw) => {
    const v = raw.trim().replace(/^["']|["']$/g, '');
    if (v) {
      const p = problem(key, v);
      if (p) {
        console.log(`  Atenção: ${p}. Não foi guardado. Tente de novo.\n`);
        return ask(); // repete a mesma pergunta
      }
      save(key, v);
      console.log('  Guardado.\n');
    }
    i += 1;
    ask();
  });
}

rl.on('close', summary);
ask();
