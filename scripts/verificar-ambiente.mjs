import { existsSync, readFileSync } from 'node:fs';

if (/onedrive/i.test(process.cwd())) {
  console.error('ERRO: o projeto está dentro do OneDrive. Mova para C:\\dev\\connecta.');
  process.exit(1);
}

if (!existsSync('.env')) {
  console.error('ERRO: falta o ficheiro .env (copie .env.example).');
  process.exit(1);
}

const m = readFileSync('.env', 'utf8').match(/^CREDENTIALS_ENCRYPTION_KEY=(.+)$/m);
if (!m || Buffer.from(m[1].trim(), 'base64').length !== 32) {
  console.error('ERRO: CREDENTIALS_ENCRYPTION_KEY inválida (32 bytes em base64).');
  process.exit(1);
}
console.log('Ambiente OK.');
