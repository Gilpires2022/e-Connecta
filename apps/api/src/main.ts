import 'reflect-metadata';
import { resolve } from 'node:path';
import { config } from 'dotenv';
// O .env vive na raiz do monorepo (C:\dev\connecta\.env).
// override: o .env manda sempre, mesmo que o terminal tenha variáveis antigas.
// Nunca partilhar o conteúdo do .env (palavra-passe da base de dados e chave de cifragem).
config({ path: resolve(__dirname, '../../../.env'), quiet: true, override: true });

import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(cookieParser());
  app.enableCors({
    origin: process.env.WEB_PUBLIC_URL ?? 'http://localhost:3300',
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
