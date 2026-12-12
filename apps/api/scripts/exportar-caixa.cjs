// Exporta uma caixa IMAP ligada no e-Connecta para ficheiros .eml (com anexos), organizados por pessoa.
//
// Uso (a partir de C:\dev\connecta\apps\api):
//   node scripts/exportar-caixa.cjs contar   --conta gilberto.pires@grupolampreia.com
//   node scripts/exportar-caixa.cjs exportar --conta gilberto.pires@grupolampreia.com --destino "C:\...\MENSAGENS E-MAIL"
//   node scripts/exportar-caixa.cjs conferir --conta ... --destino "..."
//
// "contar" e "conferir" só leem. "exportar" só lê do servidor e escreve no disco: nada é apagado.
// As credenciais vêm da base de dados do e-Connecta (cifradas) e da chave do .env. Nunca são escritas.
const { resolve, join, dirname } = require('node:path');
const fs = require('node:fs');
const { createHash, createDecipheriv } = require('node:crypto');
require('dotenv').config({ path: resolve(__dirname, '../../../.env'), quiet: true });
const { Client } = require('pg');
const { ImapFlow } = require('imapflow');

// Uma cópia da mensagem por pessoa: destinatários em "Enviados para", remetente em "Recebidos de".
const PASTA_ENVIADOS = 'Enviados para';
const PASTA_RECEBIDOS = 'Recebidos de';
/** Endereços das contas do próprio utilizador no e-Connecta (mensagens delas contam como enviadas). */
let MEUS = new Set();
const MANIFESTO = '_exportacao-connecta.jsonl';

// ---------- argumentos ----------
const [, , modo, ...resto] = process.argv;
const args = {};
for (let i = 0; i < resto.length; i++) {
  if (resto[i].startsWith('--')) {
    args[resto[i].slice(2)] = resto[i + 1];
    i++;
  }
}
if (!['contar', 'exportar', 'conferir', 'apagar', 'sugerir'].includes(modo) || !args.conta) {
  console.error(
    'Uso: node scripts/exportar-caixa.cjs <contar|exportar|conferir> --conta <endereço> [--destino <pasta>]',
  );
  process.exit(2);
}

// ---------- credenciais (mesmo formato que src/vault/vault.ts) ----------
function abrir(sealed) {
  const k = Buffer.from(process.env.CREDENTIALS_ENCRYPTION_KEY ?? '', 'base64');
  if (k.length !== 32) throw new Error('CREDENTIALS_ENCRYPTION_KEY em falta ou inválida no .env.');
  const [v, iv, tag, data] = sealed.split('.');
  if (v !== 'v1') throw new Error('Credenciais com formato desconhecido.');
  const d = createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return JSON.parse(
    Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8'),
  );
}

async function lerConta(endereco) {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    const r = await db.query(
      'SELECT address, credentials, "imapHost", "imapPort" FROM "EmailAccount" WHERE lower(address) = lower($1) AND "imapHost" IS NOT NULL LIMIT 1',
      [endereco],
    );
    if (!r.rows[0])
      throw new Error(`A conta ${endereco} não está ligada no e-Connecta (ou não é IMAP).`);
    const meus = await db.query(
      'SELECT lower(address) a FROM "EmailAccount" WHERE "userId" = (SELECT "userId" FROM "EmailAccount" WHERE lower(address) = lower($1) LIMIT 1)',
      [endereco],
    );
    MEUS = new Set(meus.rows.map((x) => x.a));
    return r.rows[0];
  } finally {
    await db.end();
  }
}

async function ligar(conta) {
  const c = abrir(conta.credentials);
  const client = new ImapFlow({
    host: conta.imapHost,
    port: conta.imapPort ?? 993,
    secure: true,
    auth: { user: c.username, pass: c.password },
    logger: false,
    tls: { rejectUnauthorized: true },
    connectionTimeout: 30000,
    greetingTimeout: 30000,
  });
  client.on('error', () => undefined);
  await client.connect();
  return client;
}

// ---------- classificação das pastas ----------
function tipoPasta(p) {
  const nome = (p.name || p.path).toLowerCase();
  const su = p.specialUse;
  if (su === '\\Sent' || /^(sent|enviad|sent items|sent messages|itens enviados)/.test(nome))
    return 'enviados';
  if (su === '\\Trash' || /^(trash|lixo|deleted)/.test(nome)) return 'lixo';
  if (su === '\\Junk' || /^(junk|spam|lixo eletr)/.test(nome)) return 'spam';
  if (su === '\\Drafts' || /^(drafts|rascunho)/.test(nome)) return 'rascunhos';
  return 'recebidos';
}
const EXPORTAR = new Set(['enviados', 'recebidos']);

// ---------- nomes de ficheiros seguros para o Windows ----------
function limpar(s, max) {
  let t = String(s ?? '')
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  if (t.length > max)
    t = t
      .slice(0, max)
      .trim()
      .replace(/[. ]+$/, '');
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(t)) t = `_${t}`;
  return t;
}
/** Todas as pessoas da mensagem: destinatários (enviadas) ou remetentes (recebidas). Cada uma recebe uma cópia. */
function pessoasDe(env, tipo) {
  const lista = (
    tipo === 'enviados'
      ? [...(env.to ?? []), ...(env.cc ?? []), ...(env.bcc ?? [])]
      : (env.from ?? [])
  ).filter((x) => x && (x.address || x.name));
  if (!lista.length)
    return [
      { chave: '(sem endereço)', nome: tipo === 'enviados' ? 'Sem destinatário' : 'Sem remetente' },
    ];
  const vistos = new Map();
  for (const p of lista) {
    const addr = (p.address || '').toLowerCase();
    // Nome curto e sem aspas, mas o e-mail fica sempre inteiro no fim.
    const nome = limpar(String(p.name ?? '').replace(/^['"\s]+|['"\s]+$/g, ''), 50);
    const chave = addr || nome;
    if (chave && !vistos.has(chave))
      vistos.set(chave, {
        chave,
        nome: nome && nome.toLowerCase() !== addr ? `${nome} (${addr})` : addr || nome,
      });
  }
  return [...vistos.values()];
}
function dataTxt(d) {
  const x = d instanceof Date && !isNaN(d) ? d : new Date(0);
  const z = (n) => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${z(x.getMonth() + 1)}-${z(x.getDate())} ${z(x.getHours())}${z(x.getMinutes())}`;
}
const mb = (b) => `${(b / 1024 / 1024).toFixed(1)} MB`;

// ---------- manifesto (permite retomar e, mais tarde, saber o que já está guardado) ----------
function lerManifesto(destino) {
  const f = join(destino, MANIFESTO);
  const m = new Map();
  if (fs.existsSync(f)) {
    for (const linha of fs.readFileSync(f, 'utf8').split('\n')) {
      if (!linha.trim()) continue;
      const r = JSON.parse(linha);
      m.set(`${r.pasta}|${r.uidValidity}|${r.uid}`, r);
    }
  }
  return m;
}

async function listarPastas(client) {
  const pastas = await client.list();
  return pastas.filter((p) => !(p.flags && p.flags.has('\\Noselect')));
}

async function mensagensDe(client, path) {
  const lock = await client.getMailboxLock(path);
  try {
    const uidValidity = String(client.mailbox.uidValidity);
    const msgs = [];
    if (client.mailbox.exists > 0) {
      for await (const m of client.fetch('1:*', {
        uid: true,
        envelope: true,
        internalDate: true,
        size: true,
      })) {
        msgs.push({
          uid: m.uid,
          envelope: m.envelope ?? {},
          data: m.internalDate ?? m.envelope?.date,
          size: m.size ?? 0,
        });
      }
    }
    return { uidValidity, msgs };
  } finally {
    lock.release();
  }
}

// ---------- modos ----------
async function contar(client) {
  const umAno = Date.now() - 365 * 24 * 3600 * 1000;
  let tot = { n: 0, b: 0, velhas: 0, bVelhas: 0 };
  console.log('Pasta | tipo | mensagens | tamanho | com mais de 1 ano (tamanho)');
  for (const p of await listarPastas(client)) {
    const tipo = tipoPasta(p);
    const { msgs } = await mensagensDe(client, p.path);
    const b = msgs.reduce((s, m) => s + m.size, 0);
    const v = msgs.filter((m) => new Date(m.data).getTime() < umAno);
    const bv = v.reduce((s, m) => s + m.size, 0);
    tot = {
      n: tot.n + msgs.length,
      b: tot.b + b,
      velhas: tot.velhas + v.length,
      bVelhas: tot.bVelhas + bv,
    };
    const datas = msgs
      .map((m) => new Date(m.data).getTime())
      .filter((t) => t > 0)
      .sort((a, b) => a - b);
    const intervalo = datas.length
      ? ` [${dataTxt(new Date(datas[0])).slice(0, 10)} a ${dataTxt(new Date(datas.at(-1))).slice(0, 10)}]`
      : '';
    console.log(
      `${p.path} | ${tipo} | ${msgs.length} | ${mb(b)} | ${v.length} (${mb(bv)})${intervalo}`,
    );
  }
  console.log(`TOTAL | | ${tot.n} | ${mb(tot.b)} | ${tot.velhas} (${mb(tot.bVelhas)})`);
}

async function exportar(client, destino) {
  fs.mkdirSync(destino, { recursive: true });
  const manifesto = lerManifesto(destino);
  const fManifesto = fs.openSync(join(destino, MANIFESTO), 'a');
  // pessoa -> nome de pasta já usado (para não dividir a mesma pessoa em duas pastas)
  const nomesPessoas = new Map();
  for (const r of manifesto.values()) {
    (r.pessoas ?? [r.pessoa]).forEach((ps, i) => {
      const f = (r.copias ?? [r.ficheiro])[i];
      if (ps && f) nomesPessoas.set(`${r.tipo}|${ps}`, dirname(f).split(/[\\/]/).pop());
    });
  }
  let novos = 0,
    saltados = 0,
    erros = 0;
  for (const p of await listarPastas(client)) {
    const tipoP = tipoPasta(p);
    if (!EXPORTAR.has(tipoP)) {
      console.log(`- ${p.path}: ignorada (${tipoP})`);
      continue;
    }
    const { uidValidity, msgs } = await mensagensDe(client, p.path);
    console.log(`- ${p.path}: ${msgs.length} mensagens`);
    const lock = await client.getMailboxLock(p.path);
    try {
      for (const m of msgs) {
        const id = `${p.path}|${uidValidity}|${m.uid}`;
        if (manifesto.has(id) && fs.existsSync(join(destino, manifesto.get(id).ficheiro))) {
          saltados++;
          continue;
        }
        try {
          // Enviada = está na pasta de enviados ou o remetente é uma das contas do próprio utilizador.
          const deMim = (m.envelope.from ?? []).some((x) =>
            MEUS.has((x.address || '').toLowerCase()),
          );
          const tipo = tipoP === 'enviados' || deMim ? 'enviados' : 'recebidos';
          const raiz = tipo === 'enviados' ? PASTA_ENVIADOS : PASTA_RECEBIDOS;
          const pessoas = pessoasDe(m.envelope, tipo);
          const nomeF = `${dataTxt(new Date(m.data))} - ${limpar(m.envelope.subject, 70) || '(sem assunto)'} [${m.uid}].eml`;
          const { content } = await client.download(String(m.uid), undefined, { uid: true });
          const partes = [];
          for await (const c of content) partes.push(c);
          const buf = Buffer.concat(partes);
          if (!buf.length) throw new Error('mensagem vazia');
          const t = new Date(m.data);
          const copias = [];
          for (const pessoa of pessoas) {
            const kp = `${tipo}|${pessoa.chave}`;
            if (!nomesPessoas.has(kp))
              nomesPessoas.set(kp, limpar(pessoa.nome, 120) || 'Desconhecido');
            const rel = join(raiz, nomesPessoas.get(kp), nomeF);
            const abs = join(destino, rel);
            fs.mkdirSync(dirname(abs), { recursive: true });
            fs.writeFileSync(abs, buf);
            if (fs.statSync(abs).size !== buf.length)
              throw new Error('tamanho no disco não confere');
            if (!isNaN(t)) fs.utimesSync(abs, t, t);
            copias.push(rel);
          }
          const reg = {
            pasta: p.path,
            uidValidity,
            uid: m.uid,
            tipo,
            pessoas: pessoas.map((x) => x.chave),
            messageId: m.envelope.messageId ?? null,
            data: isNaN(t) ? null : t.toISOString(),
            bytes: buf.length,
            sha256: createHash('sha256').update(buf).digest('hex'),
            ficheiro: copias[0],
            copias,
          };
          fs.writeSync(fManifesto, JSON.stringify(reg) + '\n');
          manifesto.set(id, reg);
          novos++;
          if (novos % 100 === 0) console.log(`  ... ${novos} guardadas`);
        } catch (e) {
          erros++;
          console.log(`  ERRO na mensagem ${m.uid} de ${p.path}: ${e.message}`);
        }
      }
    } finally {
      lock.release();
    }
  }
  fs.closeSync(fManifesto);
  console.log(`Fim: ${novos} guardadas agora, ${saltados} já estavam guardadas, ${erros} erros.`);
  console.log('RESULTADO:' + JSON.stringify({ novos, saltados, erros }));
}

async function conferir(client, destino) {
  const manifesto = lerManifesto(destino);
  let ok = 0,
    falta = 0,
    estragado = 0;
  for (const p of await listarPastas(client)) {
    const tipo = tipoPasta(p);
    if (!EXPORTAR.has(tipo)) continue;
    const { uidValidity, msgs } = await mensagensDe(client, p.path);
    let okP = 0,
      faltaP = 0;
    for (const m of msgs) {
      const r = manifesto.get(`${p.path}|${uidValidity}|${m.uid}`);
      const fs_ = r ? (r.copias ?? [r.ficheiro]).map((f) => join(destino, f)) : [];
      if (!r || !fs_.every((f) => fs.existsSync(f))) {
        falta++;
        faltaP++;
        continue;
      }
      if (
        fs_.some((f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex') !== r.sha256)
      ) {
        estragado++;
        faltaP++;
        continue;
      }
      ok++;
      okP++;
    }
    console.log(
      `${p.path}: no servidor ${msgs.length}, guardadas e conferidas ${okP}, em falta ${faltaP}`,
    );
  }
  console.log(`TOTAL: ${ok} conferidas, ${falta} em falta, ${estragado} com ficheiro diferente.`);
}

// Apaga do servidor só mensagens anteriores à data que estão guardadas e conferidas (sha256) no disco.
// Sem --confirmo sim, só mostra o que apagaria.
async function apagar(client, destino, antesDe, confirmado) {
  const corte = new Date(`${antesDe}T00:00:00Z`);
  if (isNaN(corte)) throw new Error('Data inválida em --antes-de (use AAAA-MM-DD).');
  const manifesto = lerManifesto(destino);
  let total = 0,
    bytes = 0,
    recusadas = 0;
  for (const p of await listarPastas(client)) {
    if (!EXPORTAR.has(tipoPasta(p))) continue;
    const { uidValidity, msgs } = await mensagensDe(client, p.path);
    const uids = [];
    for (const m of msgs) {
      if (!(new Date(m.data) < corte)) continue;
      const r = manifesto.get(`${p.path}|${uidValidity}|${m.uid}`);
      const abs = r && join(destino, r.ficheiro);
      if (
        !r ||
        !fs.existsSync(abs) ||
        createHash('sha256').update(fs.readFileSync(abs)).digest('hex') !== r.sha256
      ) {
        recusadas++;
        continue;
      }
      uids.push(m.uid);
      bytes += m.size;
    }
    if (!uids.length) continue;
    total += uids.length;
    console.log(`${p.path}: ${uids.length} mensagens ${confirmado ? 'apagadas' : 'a apagar'}`);
    if (confirmado) {
      const lock = await client.getMailboxLock(p.path);
      try {
        await client.messageDelete(uids.join(','), { uid: true });
      } finally {
        lock.release();
      }
    }
  }
  console.log(
    `TOTAL: ${total} mensagens (${mb(bytes)}) ${confirmado ? 'apagadas' : 'a apagar'}; ${recusadas} não guardadas no disco, ficam no servidor.`,
  );
  const q = await client.getQuota('INBOX').catch(() => null);
  if (q?.storage)
    console.log(
      `Ocupação agora: ${mb(q.storage.usage)} de ${mb(q.storage.limit)} (${q.storage.status}).`,
    );
  console.log(
    'RESULTADO:' +
      JSON.stringify({
        apagadas: confirmado ? total : 0,
        aApagar: total,
        bytes,
        recusadas,
        quota: q?.storage ?? null,
      }),
  );
}

// Sugere a data de corte: apagar as mensagens mais antigas (já guardadas e conferidas) até a caixa
// descer para cerca de --alvo % (por omissão 50). Só lê.
async function sugerir(client, destino, alvo) {
  const q = await client.getQuota('INBOX').catch(() => null);
  if (!q?.storage?.limit) throw new Error('O servidor não indica o espaço da caixa.');
  const manifesto = lerManifesto(destino);
  const todas = [];
  for (const p of await listarPastas(client)) {
    if (!EXPORTAR.has(tipoPasta(p))) continue;
    const { uidValidity, msgs } = await mensagensDe(client, p.path);
    for (const m of msgs) {
      const t = new Date(m.data).getTime();
      if (!(t > 0)) continue;
      todas.push({ t, size: m.size, guardada: manifesto.has(`${p.path}|${uidValidity}|${m.uid}`) });
    }
  }
  todas.sort((a, b) => a.t - b.t);
  const objetivo = (q.storage.limit * alvo) / 100;
  let usage = q.storage.usage,
    n = 0,
    bytes = 0,
    i = 0,
    naoGuardadas = 0;
  // Avança dia a dia (a data de corte é um dia inteiro) até chegar ao objetivo.
  let corte = null;
  while (i < todas.length && usage > objetivo) {
    const dia = new Date(todas[i].t);
    const proximo = Date.UTC(dia.getUTCFullYear(), dia.getUTCMonth(), dia.getUTCDate() + 1);
    while (i < todas.length && todas[i].t < proximo) {
      if (todas[i].guardada) {
        usage -= todas[i].size;
        bytes += todas[i].size;
        n++;
      } else naoGuardadas++;
      i++;
    }
    corte = new Date(proximo).toISOString().slice(0, 10);
  }
  const r = {
    usage: q.storage.usage,
    limit: q.storage.limit,
    percent: Math.round((q.storage.usage / q.storage.limit) * 100),
    corte,
    mensagens: n,
    bytes,
    depois: Math.round((usage / q.storage.limit) * 100),
    naoGuardadas,
  };
  console.log(
    `Apagar as anteriores a ${corte}: ${n} mensagens (${mb(bytes)}); a caixa passa de ${r.percent}% para cerca de ${r.depois}%.`,
  );
  console.log('RESULTADO:' + JSON.stringify(r));
}

(async () => {
  const conta = await lerConta(args.conta);
  const client = await ligar(conta);
  try {
    if (modo === 'contar') await contar(client);
    else {
      if (!args.destino) throw new Error('Falta --destino <pasta>.');
      if (modo === 'exportar') await exportar(client, resolve(args.destino));
      else if (modo === 'apagar')
        await apagar(client, resolve(args.destino), args['antes-de'], args.confirmo === 'sim');
      else if (modo === 'sugerir')
        await sugerir(client, resolve(args.destino), Number(args.alvo ?? 50));
      else await conferir(client, resolve(args.destino));
    }
  } finally {
    await client.logout().catch(() => undefined);
  }
})().catch((e) => {
  console.error('Falhou:', e.message);
  process.exit(1);
});
