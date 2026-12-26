// Roda no navegador: converte qualquer imagem para JPG e reduz antes do upload.
// Foto de celular passa fácil dos 4,5 MB que a Vercel aceita por request.

const LADO_MAX = 3200;
const QUALIDADE = 0.85;
export const MAX_BYTES_REQUEST = 4 * 1024 * 1024;

export function ehFoto(file: { name: string; type: string }): boolean {
  return file.type.startsWith("image/") || /\.(jpe?g|jfif|png|webp|heic|heif|avif|gif|bmp|tiff?)$/i.test(file.name);
}

export function dimensoesReduzidas(largura: number, altura: number): { w: number; h: number } {
  const escala = Math.min(1, LADO_MAX / Math.max(largura, altura));
  return { w: Math.round(largura * escala), h: Math.round(altura * escala) };
}

/** Uma foto por request (cada leitura leva uns 20s); os demais arquivos seguem juntos. */
export function agruparEnvios<T extends { name: string; type: string }>(files: T[]): T[][] {
  const outros = files.filter((f) => !ehFoto(f));
  const fotos = files.filter(ehFoto).map((f) => [f]);
  return outros.length ? [outros, ...fotos] : fotos;
}

/** HEIC/HEIF começa com uma caixa "ftyp". Olha o conteúdo porque há HEIC renomeado para .jpg. */
export async function pareceHeic(file: Blob): Promise<boolean> {
  return (await file.slice(4, 8).text()) === "ftyp";
}

async function abrirImagem(file: File): Promise<ImageBitmap> {
  try {
    // from-image aplica a rotação do EXIF.
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    if (!(await pareceHeic(file))) {
      throw new Error("Não consegui abrir esta imagem: o navegador não lê esse formato ou o arquivo está corrompido. Envie em JPG ou PNG.");
    }
  }
  // Fora do Safari o navegador não abre HEIC. O decodificador tem ~3 MB, então só é baixado aqui.
  let heicTo: typeof import("heic-to").heicTo;
  try {
    ({ heicTo } = await import("heic-to"));
  } catch {
    throw new Error("Não consegui baixar o conversor de HEIC. Confira a conexão e tente de novo.");
  }
  try {
    return await heicTo({ blob: file, type: "bitmap" });
  } catch {
    throw new Error("Não consegui converter esta foto HEIC. Exporte como JPG e envie de novo.");
  }
}

export async function prepararFoto(file: File): Promise<File> {
  const bitmap = await abrirImagem(file);
  try {
    const { w, h } = dimensoesReduzidas(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Não consegui preparar esta foto.");
    ctx.fillStyle = "#fff"; // PNG transparente viraria preto no JPEG
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", QUALIDADE));
    if (!blob) throw new Error("Não consegui preparar esta foto.");
    if (blob.size > MAX_BYTES_REQUEST) throw new Error("Foto grande demais. Tente uma foto mais simples do cupom.");
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } finally {
    bitmap.close();
  }
}
