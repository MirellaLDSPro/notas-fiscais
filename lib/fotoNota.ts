import { createCanvas, loadImage } from "@napi-rs/canvas";
import type { ParsedNota } from "./db";
import { digitoVerificadorOk } from "./portais/sp";

export type ImagemMediaType = "image/jpeg" | "image/png" | "image/webp";
export type ImagemParte = { mediaType: ImagemMediaType; data: Buffer };

/** Identifica pelo conteúdo, não pela extensão (foto de celular vem com nome qualquer). */
export function detectarImagem(buf: Buffer): ImagemMediaType | "heic" | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.readUInt32BE(0) === 0x89504e47) return "image/png";
  const ascii = buf.toString("latin1", 0, 12);
  if (ascii.startsWith("RIFF") && ascii.endsWith("WEBP")) return "image/webp";
  if (/^ftyp(hei[cxms]|hev[cx]|mif1|msf1)$/.test(ascii.slice(4))) return "heic";
  return null;
}

// O modelo reduz cada imagem para ~1,2 megapixel (lado maior de 1568px). Um
// cupom comprido inteiro nesse tamanho perde legibilidade, então fotos altas
// vão em partes, com sobreposição para não cortar um item ao meio.
const LADO_MAX_MODELO = 1568;
const PIXELS_MAX_MODELO = LADO_MAX_MODELO * 28 * 28;
const SOBREPOSICAO = 0.06;
const MAX_PARTES = 4;

export function quantasPartes(largura: number, altura: number): number {
  if (Math.max(largura, altura) <= LADO_MAX_MODELO && largura * altura <= PIXELS_MAX_MODELO) return 1;
  const proporcao = altura / largura;
  if (proporcao < 1.2) return 1;
  return Math.min(MAX_PARTES, Math.max(2, Math.round(proporcao * 1.5)));
}

export async function dividirFoto(buf: Buffer, mediaType: ImagemMediaType): Promise<ImagemParte[]> {
  const img = await loadImage(buf);
  const { width, height } = img;
  const n = quantasPartes(width, height);
  if (n === 1) return [{ mediaType, data: buf }];

  const faixa = height / n;
  const margem = (height * SOBREPOSICAO) / 2;
  return Array.from({ length: n }, (_, i) => {
    const topo = Math.floor(Math.max(0, faixa * i - margem));
    const base = Math.ceil(Math.min(height, faixa * (i + 1) + margem));
    const canvas = createCanvas(width, base - topo);
    canvas.getContext("2d").drawImage(img, 0, topo, width, base - topo, 0, 0, width, base - topo);
    return { mediaType: "image/jpeg", data: canvas.toBuffer("image/jpeg", 85) };
  });
}

/**
 * Deixa os identificadores lidos da foto no mesmo formato das outras fontes,
 * para o upsertNota reconhecer uma nota já cadastrada por PDF ou QR Code.
 */
export function normalizarNotaDeFoto(nota: ParsedNota): ParsedNota {
  const digitos = nota.cnpj?.replace(/\D/g, "") ?? "";
  const numero = nota.numero.replace(/\D/g, "").replace(/^0+/, "");
  return {
    ...nota,
    numero: numero || nota.numero,
    cnpj:
      digitos.length === 14
        ? digitos.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
        : nota.cnpj,
    // Um dígito trocado gera uma chave errada; melhor ficar sem.
    chave_acesso:
      nota.chave_acesso && digitoVerificadorOk(nota.chave_acesso) ? nota.chave_acesso : null,
  };
}
