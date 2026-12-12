import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/**
 * Descarrega imagens remotas no servidor (secção 11): o remetente vê o pedido do servidor,
 * nunca do browser do utilizador, e não sabe quando o e-mail é aberto.
 * Proteções: só http/https, sem endereços internos, máximo 5 MB, só imagens raster.
 */
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
  'image/bmp',
]);

function isPrivate(ip: string): boolean {
  if (isIP(ip) === 6) {
    const l = ip.toLowerCase();
    return (
      l === '::1' ||
      l.startsWith('fc') ||
      l.startsWith('fd') ||
      l.startsWith('fe80') ||
      l.startsWith('::ffff:127.') ||
      l === '::'
    );
  }
  const [a, b] = ip.split('.').map(Number) as [number, number];
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

async function assertPublic(url: URL) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new Error('Protocolo não permitido.');
  const addrs = await lookup(url.hostname, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivate(a.address)))
    throw new Error('Endereço não permitido.');
}

export interface DownloadedImage {
  contentType: string;
  data: Buffer;
}

export async function downloadImage(rawUrl: string): Promise<DownloadedImage | null> {
  let url = new URL(rawUrl);
  // Segue no máximo 3 redirecionamentos, verificando cada destino.
  for (let hop = 0; hop < 4; hop++) {
    await assertPublic(url);
    const res = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; ConnectaImageFetcher/1.0)',
        accept: 'image/*',
      },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = new URL(res.headers.get('location')!, url);
      continue;
    }
    if (!res.ok || !res.body) return null;
    const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    if (!ALLOWED.has(type)) return null;
    const declared = Number(res.headers.get('content-length') ?? 0);
    if (declared > MAX_BYTES) return null;
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      total += chunk.length;
      if (total > MAX_BYTES) return null;
      chunks.push(Buffer.from(chunk));
    }
    const data = Buffer.concat(chunks);
    // Pixel de rastreio disfarçado: GIF/PNG minúsculo (1x1).
    if (data.length < 120 && (type === 'image/gif' || type === 'image/png')) return null;
    return { contentType: type === 'image/jpg' ? 'image/jpeg' : type, data };
  }
  return null;
}
