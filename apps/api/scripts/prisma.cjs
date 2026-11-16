// Corre a CLI do Prisma com as variáveis do .env da raiz (C:\dev\connecta\.env).
// Uso: node scripts/prisma.cjs migrate dev
const { resolve } = require('node:path');
const { spawnSync } = require('node:child_process');
require('dotenv').config({ path: resolve(__dirname, '../../../.env'), quiet: true });

const result = spawnSync('prisma', process.argv.slice(2), {
  stdio: 'inherit',
  shell: true,
  env: process.env,
});
process.exit(result.status ?? 1);
