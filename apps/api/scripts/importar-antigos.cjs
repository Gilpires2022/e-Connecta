// Junta ao arquivo de e-mail as mensagens antigas guardadas noutros formatos:
// ficheiros .eml/.wdseml, caixas do Thunderbird (mbox) e ficheiros do Outlook (.pst).
// Cada mensagem fica em "Enviados para\<pessoa>" (uma cópia por destinatário) ou
// "Recebidos de\<pessoa>" (remetente). Mensagens repetidas (mesmo Message-ID) entram só uma vez,
// e as que já estão no arquivo são saltadas. Os ficheiros de origem nunca são alterados nem apagados.
//
// Uso (a partir de C:\dev\connecta\apps\api):
//   node scripts/importar-antigos.cjs --destino "<MENSAGENS E-MAIL>" --origem "<pasta ou ficheiro>" [--origem ...] [--aplicar]
// Sem --aplicar só conta (não escreve nada). Para ler .pst é preciso o pacote pst-extractor
// (indicar a pasta onde está instalado com --pstlib <pasta>/node_modules).
const { resolve, join, dirname, basename, extname } = require('node:path');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
require('dotenv').config({ path: resolve(__dirname, '../../../.env'), quiet: true });
const { Client } = require('pg');
const { simpleParser } = require('mailparser');
const MailComposer = require('nodemailer/lib/mail-composer');

const ENV = 'Enviados para',
  REC = 'Recebidos de';
const MANIFESTO_EXPORT = '_exportacao-connecta.jsonl';
const MANIFESTO = '_importacao-antigos.jsonl';
// Pastas de lixo, spam, rascunhos e por enviar não entram.
const IGNORAR =
  /^(trash|lixo|deleted items|deleted messages|itens eliminados|junk|junk e-mail|spam|lixo eletr.*|drafts|rascunhos.*|unsent messages|templates|modelos|outbox|caixa de sa.da)$/i;

const args = { origem: [] };
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === '--aplicar') args.aplicar = true;
  else if (a === '--origem') args.origem.push(process.argv[++i]);
  else if (a.startsWith('--')) args[a.slice(2)] = process.argv[++i];
}
if (!args.destino || !args.origem.length) {
  console.error(
    'Uso: node scripts/importar-antigos.cjs --destino <pasta> --origem <pasta|ficheiro> [...] [--aplicar] [--pstlib <node_modules>]',
  );
  process.exit(2);
}
const DEST = resolve(args.destino);

const sha = (b) => createHash('sha256').update(b).digest('hex');
function limpar(s, max) {
  let t = String(s ?? '')
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, ' ')
    .replace(/^['"\s]+|['"\s]+$/g, '')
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
function dataTxt(d) {
  const x = d instanceof Date && !isNaN(d) ? d : new Date(0);
  const z = (n) => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${z(x.getMonth() + 1)}-${z(x.getDate())} ${z(x.getHours())}${z(x.getMinutes())}`;
}
const lista = (a) =>
  (Array.isArray(a) ? a : a ? [a] : [])
    .flatMap((x) => x.value ?? [])
    .flatMap((x) => (x.group ? x.group : [x]));
const ignorado = (path) =>
  path.split(/[\\/]/).some((seg) => IGNORAR.test(seg.replace(/\.(sbd|mozmsgs)$/i, '')));

// ---------- leitura das origens ----------
/** Mensagens de uma caixa mbox do Thunderbird, lidas aos poucos (os ficheiros podem ter vários GB). */
async function* lerMbox(file) {
  const SEP = Buffer.from('\nFrom ');
  let resto = Buffer.alloc(0);
  const valida = (buf, i) => {
    // linha "From ..." de separação: "From - Tue Jul 02 12:00:00 2026" ou "From endereço data"
    const fim = buf.indexOf(10, i + 1);
    const linha = buf
      .subarray(i + 1, fim < 0 ? Math.min(buf.length, i + 200) : fim)
      .toString('latin1');
    return /^From (-|\S+) +\w{3} \w{3} +\d/.test(linha);
  };
  for await (const chunk of fs.createReadStream(file, { highWaterMark: 8 << 20 })) {
    let buf = Buffer.concat([resto, chunk]);
    let inicio = 0,
      pos = 1;
    while ((pos = buf.indexOf(SEP, pos)) >= 0) {
      if (buf.indexOf(10, pos + 1) < 0) break; // linha ainda incompleta
      if (valida(buf, pos)) {
        yield buf.subarray(inicio, pos + 1);
        inicio = pos + 1;
      }
      pos += 1;
    }
    resto = buf.subarray(inicio);
  }
  if (resto.length) yield resto;
}
/** Tira a linha "From ..." do início e diz se a mensagem foi apagada no Thunderbird. */
function limparMbox(raw) {
  let b = raw;
  if (b.subarray(0, 5).toString('latin1') === 'From ') {
    const nl = b.indexOf(10);
    b = b.subarray(nl + 1);
  }
  const cab = b.subarray(0, 4000).toString('latin1');
  const st = /^X-Mozilla-Status: *([0-9a-f]{4})/im.exec(cab);
  const apagada = st ? (parseInt(st[1], 16) & 0x0008) !== 0 : false;
  // corpo com ">From " é o escape do mbox
  return {
    buf: Buffer.from(b.toString('latin1').replace(/^>(>*From )/gm, '$1'), 'latin1'),
    apagada,
  };
}

async function* lerPst(file) {
  if (!args.pstlib)
    throw new Error('Para ler .pst indique --pstlib <pasta node_modules com pst-extractor>.');
  const { PSTFile } = require(join(args.pstlib, 'pst-extractor'));
  const pst = new PSTFile(file);
  async function* pasta(f, caminho) {
    const nome = f.displayName || '';
    const c = caminho ? `${caminho}/${nome}` : nome;
    if (IGNORAR.test(nome)) return;
    const proxima = () => {
      try {
        return f.getNextChild();
      } catch (e) {
        console.log(`  aviso: parte da pasta "${c}" do .pst não se consegue ler (${e.message})`);
        return null;
      }
    };
    let subs = [];
    try {
      subs = f.hasSubfolders ? f.getSubFolders() : [];
    } catch (e) {
      console.log(`  aviso: subpastas de "${c}" do .pst não se conseguem ler (${e.message})`);
    }
    let total = 0;
    try {
      total = f.contentCount;
    } catch {}
    if (total > 0) {
      let m = proxima();
      while (m) {
        if (/^IPM\.Note/i.test(m.messageClass || 'IPM.Note')) {
          try {
            yield { buf: await pstParaMime(m), origem: `${file}#${c}` };
          } catch (e) {
            console.log(`  aviso: mensagem do .pst ignorada (${e.message})`);
          }
        }
        m = proxima();
      }
    }
    for (const s of subs) yield* pasta(s, c);
  }
  yield* pasta(pst.getRootFolder(), '');
  pst.close?.();
}
function lerStream(st) {
  if (!st) return Buffer.alloc(0);
  const len = Number(st.length);
  const out = Buffer.alloc(len);
  st.readCompletely(out);
  return out;
}
/** Converte uma mensagem do Outlook em .eml (cabeçalhos, texto, HTML e anexos). */
async function pstParaMime(m) {
  const para = [],
    cc = [],
    bcc = [];
  for (let i = 0; i < m.numberOfRecipients; i++) {
    const r = m.getRecipient(i);
    if (!r) continue;
    const addr = r.smtpAddress || (/@/.test(r.emailAddress) ? r.emailAddress : '');
    const a = { name: r.displayName || '', address: addr || r.displayName || '' };
    (r.recipientType === 2 ? cc : r.recipientType === 3 ? bcc : para).push(a);
  }
  const anexos = [];
  for (let i = 0; i < m.numberOfAttachments; i++) {
    const a = m.getAttachment(i);
    const content = lerStream(a.fileInputStream);
    if (!content.length) continue;
    anexos.push({
      filename: a.longFilename || a.filename || `anexo-${i + 1}`,
      contentType: a.mimeTag || undefined,
      content,
      cid: a.contentId || undefined,
    });
  }
  const from =
    m.senderEmailAddress && /@/.test(m.senderEmailAddress)
      ? { name: m.senderName || '', address: m.senderEmailAddress }
      : m.senderName || undefined;
  const quando = m.clientSubmitTime || m.messageDeliveryTime || null;
  // Sem Message-ID no Outlook (acontece nos enviados): cria um fixo a partir do conteúdo,
  // para a mesma mensagem ser reconhecida como repetida noutra cópia do .pst.
  const messageId =
    m.internetMessageId ||
    `<pst-${sha([m.senderEmailAddress, m.subject, quando?.toISOString(), m.displayTo, (m.body || m.bodyHTML || '').slice(0, 20000)].join('|')).slice(0, 32)}@connecta.local>`;
  const mail = new MailComposer({
    from,
    to: para.length ? para : undefined,
    cc: cc.length ? cc : undefined,
    bcc: bcc.length ? bcc : undefined,
    subject: m.subject || '',
    date: quando || undefined,
    messageId,
    text: m.body || undefined,
    html: m.bodyHTML || undefined,
    attachments: anexos,
  });
  mail.mail.keepBcc = true;
  return await mail.compile().build();
}

/** Percorre uma origem e devolve cada mensagem em bruto. */
async function* mensagens(origem) {
  const st = fs.statSync(origem);
  if (st.isFile()) return yield* ficheiro(origem);
  const pilha = [origem];
  while (pilha.length) {
    const d = pilha.pop();
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) {
        if ([ENV, REC].includes(e.name) && d === DEST) continue;
        if (ignorado(e.name)) continue;
        pilha.push(p);
      } else yield* ficheiro(p);
    }
  }
}
async function* ficheiro(p) {
  const ext = extname(p).toLowerCase();
  if (ignorado(basename(p, ext)) || ignorado(dirname(p))) return;
  if (ext === '.eml' || ext === '.wdseml') {
    const { buf, apagada } = limparMbox(fs.readFileSync(p));
    if (!apagada) yield { buf, origem: p };
  } else if (ext === '.pst') {
    if (fs.statSync(p).size > 1024) yield* lerPst(p);
  } else if (ext === '') {
    const fd = fs.openSync(p, 'r');
    const cab = Buffer.alloc(5);
    fs.readSync(fd, cab, 0, 5, 0);
    fs.closeSync(fd);
    if (cab.toString('latin1') !== 'From ') return;
    for await (const raw of lerMbox(p)) {
      const { buf, apagada } = limparMbox(raw);
      if (!apagada && buf.length > 20) yield { buf, origem: p };
    }
  }
}

// ---------- principal ----------
(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const meus = new Set(
    (await db.query('SELECT lower(address) a FROM "EmailAccount"')).rows.map((r) => r.a),
  );
  await db.end();

  // o que já está no arquivo (pela exportação do servidor e importações anteriores)
  const jaTem = new Set();
  const nomesPastas = new Map(); // "tipo|email" -> nome de pasta já usado
  for (const f of [MANIFESTO_EXPORT, MANIFESTO]) {
    const fm = join(DEST, f);
    if (!fs.existsSync(fm)) continue;
    for (const l of fs.readFileSync(fm, 'utf8').split('\n')) {
      if (!l.trim()) continue;
      const r = JSON.parse(l);
      if (r.messageId) jaTem.add(r.messageId.toLowerCase());
      jaTem.add(r.sha256);
      (r.pessoas ?? []).forEach((ps, i) => {
        const c = (r.copias ?? [])[i];
        if (ps && c) nomesPastas.set(`${r.tipo}|${ps}`, c.split(/[\\/]/)[1]);
      });
    }
  }
  for (const [raiz, tipo] of [
    [ENV, 'enviados'],
    [REC, 'recebidos'],
  ]) {
    const d = join(DEST, raiz);
    if (!fs.existsSync(d)) continue;
    for (const n of fs.readdirSync(d)) {
      const m = /\(([^()]+@[^()]+)\)$/.exec(n) || /^([^\s()]+@[^\s()]+)$/.exec(n);
      if (m && !nomesPastas.has(`${tipo}|${m[1].toLowerCase()}`))
        nomesPastas.set(`${tipo}|${m[1].toLowerCase()}`, n);
    }
  }

  const fManif = args.aplicar ? fs.openSync(join(DEST, MANIFESTO), 'a') : null;
  const est = {
    lidas: 0,
    repetidas: 0,
    novas: 0,
    enviadas: 0,
    recebidas: 0,
    ficheiros: 0,
    bytes: 0,
    erros: 0,
  };
  const porOrigem = new Map();
  for (const origem of args.origem) {
    console.log(`Origem: ${origem}`);
    for await (const { buf, origem: o } of mensagens(resolve(origem))) {
      est.lidas++;
      if (est.lidas % 500 === 0) console.log(`  ... ${est.lidas} lidas, ${est.novas} novas`);
      try {
        const h = sha(buf);
        const m = await simpleParser(buf, {
          skipHtmlToText: true,
          skipTextToHtml: true,
          skipImageLinks: true,
          skipTextLinks: true,
        });
        const id = m.messageId ? m.messageId.toLowerCase() : null;
        if ((id && jaTem.has(id)) || jaTem.has(h)) {
          est.repetidas++;
          continue;
        }
        if (id) jaTem.add(id);
        jaTem.add(h);
        const de = lista(m.from);
        const dest = [...lista(m.to), ...lista(m.cc), ...lista(m.bcc)];
        const enviado =
          de.some((x) => meus.has((x.address || '').toLowerCase())) ||
          /[\\/#](sent|sent items|sent messages|enviad[ao]s|itens enviados)([\\/]|$)/i.test(o);
        const tipo = enviado ? 'enviados' : 'recebidos';
        const vistos = new Map();
        for (const x of enviado ? dest : de) {
          const addr = (x.address || '').toLowerCase();
          const nome = limpar(x.name, 50);
          const k = addr || nome;
          if (k && !vistos.has(k))
            vistos.set(k, nome && nome.toLowerCase() !== addr && addr ? `${nome} (${addr})` : k);
        }
        if (!vistos.size) vistos.set('', enviado ? 'Sem destinatário' : 'Sem remetente');
        const data = m.date instanceof Date && !isNaN(m.date) ? m.date : null;
        const nomeF = `${dataTxt(data)} - ${limpar(m.subject, 70) || '(sem assunto)'} [${h.slice(0, 8)}].eml`;
        const copias = [];
        for (const [k, nome] of vistos) {
          const kp = `${tipo}|${k}`;
          if (!nomesPastas.has(kp)) nomesPastas.set(kp, limpar(nome, 120) || 'Desconhecido');
          const rel = join(enviado ? ENV : REC, nomesPastas.get(kp), nomeF);
          copias.push(rel);
          if (args.aplicar) {
            const abs = join(DEST, rel);
            fs.mkdirSync(dirname(abs), { recursive: true });
            fs.writeFileSync(abs, buf);
            if (sha(fs.readFileSync(abs)) !== h) throw new Error('cópia diferente no disco');
            if (data) fs.utimesSync(abs, data, data);
          }
        }
        est.novas++;
        est[enviado ? 'enviadas' : 'recebidas']++;
        est.ficheiros += copias.length;
        est.bytes += buf.length * copias.length;
        const chave = o.split('#')[0].slice(resolve(origem).length) || basename(o);
        porOrigem.set(chave, (porOrigem.get(chave) || 0) + 1);
        if (fManif) {
          fs.writeSync(
            fManif,
            JSON.stringify({
              origem: o,
              messageId: m.messageId ?? null,
              data: data?.toISOString() ?? null,
              tipo,
              pessoas: [...vistos.keys()],
              bytes: buf.length,
              sha256: h,
              ficheiro: copias[0],
              copias,
            }) + '\n',
          );
        }
      } catch (e) {
        est.erros++;
        console.log(`  ERRO (${o}): ${e.message}`);
      }
    }
  }
  if (fManif) fs.closeSync(fManif);
  console.log('\nOrigens com mensagens novas:');
  for (const [k, n] of [...porOrigem].sort((a, b) => b[1] - a[1]).slice(0, 25))
    console.log(`  ${n}  ${k}`);
  console.log(
    `\nLidas ${est.lidas}; já no arquivo ou repetidas ${est.repetidas}; novas ${est.novas} (enviadas ${est.enviadas}, recebidas ${est.recebidas}); ficheiros ${args.aplicar ? 'criados' : 'a criar'} ${est.ficheiros} (${(est.bytes / 1048576).toFixed(0)} MB); erros ${est.erros}.`,
  );
})().catch((e) => {
  console.error('Falhou:', e.message);
  process.exit(1);
});
