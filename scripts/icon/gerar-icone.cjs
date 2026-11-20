// Gera scripts/icon/connecta.ico: quadrado arredondado azul→roxo com um "C" branco.
const fs = require('fs');
const path = require('path');
function image(S) {
  const px = Buffer.alloc(S * S * 4);
  const r = S * 0.22, c1 = [0x25, 0x63, 0xeb], c2 = [0x7c, 0x3a, 0xed];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const cx = Math.min(Math.max(x + 0.5, r), S - r), cy = Math.min(Math.max(y + 0.5, r), S - r);
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    let a = Math.max(0, Math.min(1, r - d + 0.5));
    const t = (x + y) / (2 * S);
    let col = c1.map((v, i) => Math.round(v + (c2[i] - v) * t));
    // "C": anel com abertura à direita
    const dx = x + 0.5 - S / 2, dy = y + 0.5 - S / 2, rr = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    const inRing = rr > S * 0.2 && rr < S * 0.33 && Math.abs(ang) > 0.75;
    if (inRing && a > 0) col = [255, 255, 255];
    const o = ((S - 1 - y) * S + x) * 4; // BMP: de baixo para cima
    px[o] = col[2]; px[o + 1] = col[1]; px[o + 2] = col[0]; px[o + 3] = Math.round(a * 255);
  }
  const hdr = Buffer.alloc(40);
  hdr.writeUInt32LE(40, 0); hdr.writeInt32LE(S, 4); hdr.writeInt32LE(S * 2, 8);
  hdr.writeUInt16LE(1, 12); hdr.writeUInt16LE(32, 14);
  const mask = Buffer.alloc(((S + 31) >> 5) * 4 * S);
  return Buffer.concat([hdr, px, mask]);
}
const sizes = [16, 32, 48, 256];
const imgs = sizes.map(image);
const dir = Buffer.alloc(6 + 16 * sizes.length);
dir.writeUInt16LE(1, 2); dir.writeUInt16LE(sizes.length, 4);
let off = dir.length;
sizes.forEach((s, i) => {
  const e = 6 + i * 16;
  dir.writeUInt8(s === 256 ? 0 : s, e); dir.writeUInt8(s === 256 ? 0 : s, e + 1);
  dir.writeUInt16LE(1, e + 4); dir.writeUInt16LE(32, e + 6);
  dir.writeUInt32LE(imgs[i].length, e + 8); dir.writeUInt32LE(off, e + 12);
  off += imgs[i].length;
});
fs.writeFileSync(path.join(__dirname, 'connecta.ico'), Buffer.concat([dir, ...imgs]));
console.log('ok');
