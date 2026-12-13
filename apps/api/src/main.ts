import 'reflect-metadata';
import { resolve } from 'node:path';
import { config } from 'dotenv';
// O .env vive na raiz do monorepo (C:\dev\connecta\.env).
// override: o .env manda sempre, mesmo que o terminal tenha variáveis antigas.
// Nunca partilhar o conteúdo do .env (palavra-passe da base de dados e chave de cifragem).
config({ path: resolve(__dirname, '../../../.env'), quiet: true, override: true });

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { RedactingLogger } from './audit/redacting-logger';

// Origens do desktop (Tauri 2) em Windows e macOS/Linux.
const TAURI_ORIGINS = ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost'];

// WEB_PUBLIC_URL aceita várias origens separadas por vírgula.
function allowedOrigins(): string[] {
  const web = (process.env.WEB_PUBLIC_URL ?? 'http://localhost:3300')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return [...new Set([...web, ...TAURI_ORIGINS])];
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new RedactingLogger(),
  });

  // Atrás de um proxy (Nginx, Caddy, Cloudflare), defina TRUST_PROXY=1 para o req.ip ser o do cliente.
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));

  // helmet também remove o X-Powered-By.
  // cross-origin: o site (outra origem) precisa de carregar as imagens servidas pela API.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cookieParser());

  const origins = allowedOrigins();
  app.enableCors({
    // Sem Origin (curl, servidor a servidor) passa; origem desconhecida fica sem cabeçalhos CORS.
    origin: (origin, cb) => cb(null, !origin || origins.includes(origin)),
    credentials: true,
  });

  const port = Number(process.env.API_PORT ?? 4000);
  await app.listen(port);
  console.log(`e-Connecta API pronta em http://localhost:${port}`);
  const has = (p: string) =>
    (process.env[`${p}_CLIENT_ID`] ?? '').trim() && (process.env[`${p}_CLIENT_SECRET`] ?? '').trim()
      ? 'configurado'
      : 'falta configurar';
  console.log(`Google: ${has('GOOGLE')} · Microsoft: ${has('MICROSOFT')}`);
}

void bootstrap();
