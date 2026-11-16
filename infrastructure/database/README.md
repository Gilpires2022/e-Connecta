# Base de dados

PostgreSQL 17 em Docker (porta **5433** no computador, para não chocar com outros Postgres).
Camada de dados: Prisma. Esquema em `apps/api/prisma/schema.prisma`, migrações em `apps/api/prisma/migrations/`.

Comandos (na pasta `C:\dev\connecta`):

- `pnpm db:up` liga o PostgreSQL e o Redis (o Docker Desktop tem de estar aberto);
- `pnpm db:migrate` aplica as migrações pendentes;
- `pnpm --filter @connecta/api db:studio` abre um visualizador da base de dados no browser.

A palavra-passe da base de dados vive apenas no `.env` local (nunca versionado).
