// Ajuda a colocar as chaves do Google e da Microsoft no ficheiro .env local.
// Uso (na pasta C:\dev\connecta):  pnpm chaves
// As chaves ficam só neste computador; o .env nunca vai para o Git.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';

const envPath = resolve(dirname(fileURLToPath(import.meta.url)), '..', '.env');
let env = readFileSync(envPath, 'utf8');

const KEYS = [
  ['GOOGLE_CLIENT_ID', 'ID do cliente do Google (termina em .apps.googleusercontent.com)'],
  ['GOOGLE_CLIENT_SECRET', 'Chave secreta do cliente do Google (começa normalmente por GOCSPX-)'],
  ['MICROSOFT_CLIENT_ID', 'ID da aplicação (cliente) da Microsoft (formato xxxxxxxx-xxxx-...)'],
  ['MICROSOFT_CLIENT_SECRET', 'VALOR do segredo do cliente da Microsoft (não o "ID do segredo")'],
];

function current(key) {
  const m = env.match(new RegExp(`^${key}=(.*)$`, 'm'));
  return m ? m[1].trim() : '';
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
console.log('\nConfigurar chaves do Connecta. Cole cada valor e carregue Enter.');
console.log('Para manter o valor que já existe, carregue só Enter.\n');

for (const [key, label] of KEYS) {
  const has = current(key) ? ' [já preenchido]' : ' [vazio]';
  const answer = (await rl.question(`${label}${has}:\n> `)).trim().replace(/^["']|["']$/g, '');
  if (!answer) continue;
  if (key === 'MICROSOFT_CLIENT_SECRET' && /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(answer)) {
    console.log('  Atenção: isto parece o "ID do segredo". Precisa do "Valor". Não foi guardado.\n');
    continue;
  }
  env = new RegExp(`^${key}=.*$`, 'm').test(env)
    ? env.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${answer}`)
    : `${env.trimEnd()}\n${key}=${answer}\n`;
  console.log('  Guardado.\n');
}
rl.close();
writeFileSync(envPath, env);

console.log('Resumo:');
for (const [key] of KEYS) console.log(`  ${key}: ${current(key) ? 'preenchido' : 'VAZIO'}`);
console.log('\nAgora reinicie o Connecta: no terminal do "pnpm dev", Ctrl + C e depois "pnpm dev".\n');
