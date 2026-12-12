import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, Signature } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface SignatureImageRef {
  id: string;
  /** Largura em píxeis no e-mail. */
  width: number;
}

const GREETING =
  'Melhores cumprimentos | Best regards | Un saludo | Cordialement |\nCordiali saluti | 敬具';

/** Assinaturas iniciais, copiadas do documento geral (secção 6). */
const DEFAULTS: { name: string; text: string; accounts: string[] }[] = [
  {
    name: 'Pessoal',
    text: `${GREETING}

Gilberto Pires
Administrador
Telefone Portugal / WhatsApp: (+351) 910 226 390
Telefone Brasil / WhatsApp: (+55) 65 99987-6013`,
    accounts: ['gilpires@hotmail.com', 'gil.tangara@gmail.com'],
  },
  {
    name: 'Grupo Lampreia',
    text: `${GREETING}

Gilberto Pires
Representante do Empregador para HST - Grupo Lampreia
Administrador — U.C. Portuguesa
Telemóvel / WhatsApp: (+351) 910 226 390`,
    accounts: ['gilberto.pires@grupolampreia.com'],
  },
  {
    name: 'Mestrado',
    text: `${GREETING}

Gilberto Pires
Mestrando em HST
27817@stu.ipbeja.pt
Administrador
Telemóvel: (+351) 910 226 390`,
    accounts: ['27817@stu.ipbeja.pt'],
  },
];

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const MAX_IMAGE = 1024 * 1024;

export interface PublicSignature {
  id: string;
  name: string;
  text: string;
  images: SignatureImageRef[];
  accounts: string[];
}

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** HTML da assinatura. `imgSrc` decide o endereço de cada logótipo (cid: no envio, /api/... no ecrã). */
export function signatureHtml(
  text: string,
  images: SignatureImageRef[],
  imgSrc: (id: string) => string,
): string {
  const lines = esc(text).replace(/\n/g, '<br>');
  const imgs = images
    .map(
      (i) =>
        `<img src="${imgSrc(i.id)}" width="${Math.round(i.width)}" alt="" style="margin:8px 12px 0 0;vertical-align:middle;max-width:100%">`,
    )
    .join('');
  return `<div style="color:#444;font-size:13px;line-height:1.45">${lines}${imgs ? `<div>${imgs}</div>` : ''}</div>`;
}

@Injectable()
export class SignaturesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Na primeira vez, cria as assinaturas do documento e liga-as às contas. */
  private async ensureDefaults(userId: string) {
    if (await this.prisma.signature.count({ where: { userId } })) return;
    for (const d of DEFAULTS) {
      const sig = await this.prisma.signature.create({
        data: { userId, name: d.name, text: d.text },
      });
      await this.prisma.emailAccount.updateMany({
        where: { userId, address: { in: d.accounts }, defaultSignatureId: null },
        data: { defaultSignatureId: sig.id },
      });
    }
  }

  private toPublic(s: Signature & { accounts: { address: string }[] }): PublicSignature {
    return {
      id: s.id,
      name: s.name,
      text: s.text,
      images: (s.images as unknown as SignatureImageRef[]) ?? [],
      accounts: s.accounts.map((a) => a.address),
    };
  }

  async list(userId: string): Promise<PublicSignature[]> {
    await this.ensureDefaults(userId);
    const rows = await this.prisma.signature.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      include: { accounts: { select: { address: true } } },
    });
    return rows.map((r) => this.toPublic(r));
  }

  async get(userId: string, id: string): Promise<PublicSignature> {
    const s = await this.prisma.signature.findFirst({
      where: { id, userId },
      include: { accounts: { select: { address: true } } },
    });
    if (!s) throw new NotFoundException('Assinatura não encontrada.');
    return this.toPublic(s);
  }

  private parse(body: Record<string, unknown>) {
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    const text =
      typeof body.text === 'string' ? body.text.replace(/\r\n/g, '\n').slice(0, 4000) : '';
    if (!name) throw new BadRequestException('Dê um nome à assinatura.');
    const images = Array.isArray(body.images)
      ? (body.images as unknown[])
          .map((i) => i as { id?: unknown; width?: unknown })
          .filter((i) => typeof i.id === 'string')
          .map((i) => ({
            id: i.id as string,
            width: Math.min(400, Math.max(20, Number(i.width) || 120)),
          }))
          .slice(0, 6)
      : [];
    return { name, text, images };
  }

  private async checkImages(userId: string, images: SignatureImageRef[]) {
    if (!images.length) return;
    const n = await this.prisma.signatureImage.count({
      where: { userId, id: { in: images.map((i) => i.id) } },
    });
    if (n !== new Set(images.map((i) => i.id)).size)
      throw new BadRequestException('Imagem de assinatura inválida.');
  }

  async create(userId: string, body: Record<string, unknown>) {
    const d = this.parse(body);
    await this.checkImages(userId, d.images);
    const s = await this.prisma.signature.create({
      data: {
        userId,
        name: d.name,
        text: d.text,
        images: d.images as unknown as Prisma.InputJsonValue,
      },
    });
    return this.get(userId, s.id);
  }

  async update(userId: string, id: string, body: Record<string, unknown>) {
    await this.get(userId, id);
    const d = this.parse(body);
    await this.checkImages(userId, d.images);
    await this.prisma.signature.update({
      where: { id },
      data: { name: d.name, text: d.text, images: d.images as unknown as Prisma.InputJsonValue },
    });
    // Contas que usam esta assinatura por omissão.
    if (Array.isArray(body.accounts)) {
      const addrs = (body.accounts as unknown[]).filter((a): a is string => typeof a === 'string');
      await this.prisma.emailAccount.updateMany({
        where: { userId, defaultSignatureId: id, address: { notIn: addrs } },
        data: { defaultSignatureId: null },
      });
      await this.prisma.emailAccount.updateMany({
        where: { userId, address: { in: addrs } },
        data: { defaultSignatureId: id },
      });
    }
    return this.get(userId, id);
  }

  async remove(userId: string, id: string) {
    await this.get(userId, id);
    await this.prisma.signature.delete({ where: { id } });
  }

  async addImage(userId: string, file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('Escolha uma imagem.');
    if (!IMAGE_TYPES.has(file.mimetype))
      throw new BadRequestException('Use uma imagem PNG, JPG, GIF ou WebP.');
    if (file.size > MAX_IMAGE) throw new BadRequestException('A imagem tem de ter menos de 1 MB.');
    const img = await this.prisma.signatureImage.create({
      data: {
        userId,
        filename: file.originalname.slice(0, 200),
        contentType: file.mimetype,
        data: new Uint8Array(file.buffer),
      },
    });
    return { id: img.id };
  }

  async image(userId: string, id: string) {
    const img = await this.prisma.signatureImage.findFirst({ where: { id, userId } });
    if (!img) throw new NotFoundException();
    return img;
  }

  /** Dados para o envio: texto (talvez editado nesta mensagem) + logótipos. */
  async forSending(userId: string, signatureId: unknown, textOverride: unknown) {
    if (typeof signatureId !== 'string' || !signatureId) {
      return typeof textOverride === 'string' && textOverride.trim()
        ? { text: textOverride, images: [], files: [] }
        : null;
    }
    const s = await this.get(userId, signatureId);
    const files = s.images.length
      ? await this.prisma.signatureImage.findMany({
          where: { userId, id: { in: s.images.map((i) => i.id) } },
        })
      : [];
    return {
      text: typeof textOverride === 'string' ? textOverride : s.text,
      images: s.images,
      files,
    };
  }
}
