import { describe, it, expect } from "vitest";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { detectarImagem, dividirFoto, normalizarNotaDeFoto, quantasPartes } from "@/lib/fotoNota";
import { agruparEnvios, dimensoesReduzidas, ehFoto, pareceHeic } from "@/lib/prepararFoto";
import type { ParsedNota } from "@/lib/db";

const jpeg = (w: number, h: number) => createCanvas(w, h).toBuffer("image/jpeg", 80);

describe("detectarImagem", () => {
  it("reconhece pelo conteúdo", () => {
    expect(detectarImagem(jpeg(20, 20))).toBe("image/jpeg");
    expect(detectarImagem(createCanvas(20, 20).toBuffer("image/png"))).toBe("image/png");
    expect(detectarImagem(createCanvas(20, 20).toBuffer("image/webp"))).toBe("image/webp");
    expect(detectarImagem(Buffer.from("\0\0\0\x18ftypheic\0\0\0\0", "latin1"))).toBe("heic");
  });
  it("PDF, texto e buffer vazio → null", () => {
    expect(detectarImagem(Buffer.from("%PDF-1.7 conteudo"))).toBeNull();
    expect(detectarImagem(Buffer.from("data;numero;total"))).toBeNull();
    expect(detectarImagem(Buffer.alloc(0))).toBeNull();
  });
});

describe("dividirFoto", () => {
  it("divide só fotos grandes e altas", () => {
    expect(quantasPartes(455, 724)).toBe(1);
    expect(quantasPartes(3200, 2400)).toBe(1);
    expect(quantasPartes(2400, 3200)).toBe(2);
    expect(quantasPartes(800, 3200)).toBe(4);
  });
  it("as partes cobrem a foto inteira, com sobreposição", async () => {
    const partes = await dividirFoto(jpeg(1500, 2000), "image/jpeg");
    const imgs = await Promise.all(partes.map((p) => loadImage(p.data)));
    expect(imgs.map((i) => [i.width, i.height])).toEqual([[1500, 1060], [1500, 1060]]);
  });
  it("foto pequena segue sem reencodar", async () => {
    const buf = jpeg(400, 600);
    const [parte] = await dividirFoto(buf, "image/jpeg");
    expect(parte.data).toBe(buf);
  });
});

describe("normalizarNotaDeFoto", () => {
  const base: ParsedNota = {
    numero: "000012345", serie: "1", data_emissao: "15/11/2026", emitente: "X",
    cnpj: "12345678000195", chave_acesso: null, valor_total: 1, fonte: "CLAUDE", itens: [],
  };
  it("número sem zeros à esquerda e CNPJ formatado, como no PDF", () => {
    const n = normalizarNotaDeFoto(base);
    expect(n.numero).toBe("12345");
    expect(n.cnpj).toBe("12.345.678/0001-95");
  });
  it("chave só passa com dígito verificador certo", () => {
    const zeros = "0".repeat(44);
    expect(normalizarNotaDeFoto({ ...base, chave_acesso: zeros }).chave_acesso).toBe(zeros);
    expect(normalizarNotaDeFoto({ ...base, chave_acesso: "0".repeat(43) + "1" }).chave_acesso).toBeNull();
  });
});

describe("preparo no navegador", () => {
  it("reduz mantendo a proporção e não amplia", () => {
    expect(dimensoesReduzidas(4032, 3024)).toEqual({ w: 3200, h: 2400 });
    expect(dimensoesReduzidas(800, 600)).toEqual({ w: 800, h: 600 });
  });
  it("reconhece HEIC pelo conteúdo, mesmo renomeado", async () => {
    expect(await pareceHeic(new Blob(["\0\0\0\x18ftypheic"]))).toBe(true);
    expect(await pareceHeic(new Blob([new Uint8Array(jpeg(20, 20))]))).toBe(false);
    expect(await pareceHeic(new Blob([]))).toBe(false);
  });
  it("trata como foto os formatos que serão convertidos", () => {
    for (const n of ["a.heic", "a.HEIF", "a.avif", "a.gif", "a.bmp", "a.tif"]) {
      expect(ehFoto({ name: n, type: "" })).toBe(true);
    }
    for (const n of ["a.pdf", "a.csv", "a.xlsx", "a.mht"]) {
      expect(ehFoto({ name: n, type: "" })).toBe(false);
    }
  });
  it("uma foto por envio, demais arquivos juntos", () => {
    const f = (name: string, type = "") => ({ name, type });
    const [a, b, c, d] = [f("a.jpg", "image/jpeg"), f("b.pdf"), f("c.HEIC"), f("d.csv")];
    expect(ehFoto(c)).toBe(true);
    expect(agruparEnvios([a, b, c, d])).toEqual([[b, d], [a], [c]]);
    expect(agruparEnvios([a])).toEqual([[a]]);
  });
});
