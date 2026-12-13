import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { activeVersion, open, seal } from '../src/vault/vault';

const aplicar = process.argv.includes('--aplicar');
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const alvo = activeVersion();
  const contas = await prisma.emailAccount.findMany({
    where: { NOT: { credentials: { startsWith: `v${alvo}.` } } },
    select: { id: true, address: true, credentials: true },
  });
  console.log(`${contas.length} conta(s) a passar para a v${alvo}${aplicar ? '' : ' (ensaio)'}.`);

  let ok = 0;
  for (const c of contas) {
    try {
      const valor = open<unknown>(c.credentials);
      const novo = seal(valor);
      if (JSON.stringify(open(novo)) !== JSON.stringify(valor))
        throw new Error('verificação falhou');
      if (aplicar) {
        const r = await prisma.emailAccount.updateMany({
          where: { id: c.id, credentials: c.credentials },
          data: { credentials: novo },
        });
        if (r.count !== 1) throw new Error('alterada entretanto; repita o comando');
      }
      ok++;
    } catch (e) {
      console.error(`FALHOU ${c.address}: ${(e as Error).message}`);
    }
  }
  console.log(`${ok}/${contas.length} concluída(s).`);
  if (ok !== contas.length) process.exitCode = 1;
}

main().finally(() => prisma.$disconnect());
