# e-Connecta

> Tudo ligado. Tudo em fluxo.

Plataforma própria para centralizar e-mails, tarefas, projetos, calendário, contactos, documentos e produtividade. Especificação completa em [docs/product/documento-geral.md](docs/product/documento-geral.md) (v1.3).

## Estrutura

```text
apps/
  web/            Next.js + React + TypeScript
  desktop/        Tauri 2 + React + Vite
  api/            NestJS
packages/
  ui/             Design system e-Connecta
  shared/         Tipos e utilitários
  mail-core/      Núcleo de e-mail
  integrations/   Google, Microsoft, IMAP, OneDrive
  config/         Configurações TypeScript partilhadas
infrastructure/
  database/  docker/  deployment/
docs/
  architecture/  benchmark/  product/  security/
.github/workflows/
```

## Requisitos

- Node.js 22 ou superior e pnpm 10 (`corepack enable`)
- Docker (PostgreSQL e Redis locais)
- Para o desktop: Rust e os pré-requisitos do Tauri 2 para Windows (WebView2 e Microsoft C++ Build Tools)

## Primeiros passos

```bash
cp .env.example .env          # preencher localmente; o .env nunca é versionado
pnpm install
pnpm --filter "./packages/**" build
pnpm dev:api                  # http://localhost:4000/health
pnpm dev:web                  # http://localhost:3300
```

Desktop: na primeira vez, gerar os ícones a partir de uma imagem PNG quadrada e depois arrancar.

```bash
pnpm --filter @connecta/desktop tauri icon caminho/para/logo.png
pnpm dev:desktop
```

## Desenvolvimento

```bash
pnpm format:check   # verifica a formatação (Prettier)
pnpm lint           # ESLint
pnpm test           # testes (Vitest)
```

Ao correr `pnpm install`, o Husky ativa um hook de pré-commit que corre o lint-staged (ESLint e Prettier nos ficheiros alterados). O CI repete estas verificações em cada push e o Dependabot propõe atualizações de dependências todas as semanas.

## Aviso: OneDrive

Não corra o projeto a partir do OneDrive. O `node_modules`, as saídas de build e o `target/` do Rust têm dezenas de milhares de ficheiros, e o OneDrive ignora o `.gitignore`. O resultado é sincronização lenta, ficheiros bloqueados durante o build e risco de corromper a base de dados.

- Local de trabalho: `C:\dev\connecta`.
- Cópia de segurança do código: GitHub.
- Para instalar noutro computador, seguir o guia COMO INSTALAR.
- O OneDrive só serve para o arquivo `.eml` (`CONNECTA_ARCHIVE_DIR`), nunca para o código.

## Segurança

Nunca guardar palavras-passe, tokens ou chaves em ficheiros do repositório. Ver [docs/security](docs/security/README.md).
