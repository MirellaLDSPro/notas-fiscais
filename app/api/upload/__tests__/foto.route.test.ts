import { describe, it, expect, vi, beforeEach } from "vitest";
import { createCanvas } from "@napi-rs/canvas";

const parse = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { parse };
  },
}));
vi.mock("@/auth", () => ({
  auth: vi.fn(async () => ({ user: { id: "1" } })),
  userIdFromSession: vi.fn(() => 1),
}));
vi.mock("@/lib/db", () => ({
  upsertNota: vi.fn(async () => ({ id: 10, action: "inserted" })),
  upsertEstabelecimento: vi.fn(),
  recordNotaErro: vi.fn(),
}));

import { POST } from "@/app/api/upload/route";
import { recordNotaErro, upsertNota } from "@/lib/db";

const LIDA = {
  numero: "000012345", serie: "1", data_emissao: "15/11/2026", emitente: "MERCADO TESTE",
  cnpj: "12345678000195", chave_acesso: "1".repeat(44), valor_total: 10,
  itens: [{ produto: "CAFE", codigo: "1", qt: 1, un: "UN", vu: 10, vt: 10 }],
};
const foto = (w = 1500, h = 2000) => createCanvas(w, h).toBuffer("image/jpeg", 80);

async function enviar(buf: Buffer, name: string) {
  const form = new FormData();
  form.append("file", new File([new Uint8Array(buf)], name));
  const res = await POST(new Request("http://t/api/upload", { method: "POST", body: form }));
  return (await res.json()).results[0];
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ANTHROPIC_API_KEY", "teste");
  vi.spyOn(console, "error").mockImplementation(() => {});
  parse.mockResolvedValue({ parsed_output: LIDA });
});

describe("POST /api/upload com foto", () => {
  it("foto alta vai em partes, imagens antes do texto, e a nota é salva normalizada", async () => {
    const r = await enviar(foto(), "IMG_0001.jpg");
    expect(r).toMatchObject({ status: "ok", fonte: "CLAUDE" });
    const content = parse.mock.calls[0][0].messages[0].content;
    expect(content.map((c: { type: string }) => c.type)).toEqual(["image", "image", "text"]);
    expect(content[0].source.media_type).toBe("image/jpeg");
    expect(upsertNota).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ numero: "12345", cnpj: "12.345.678/0001-95", chave_acesso: null })
    );
  });

  it("foto é reconhecida mesmo com extensão errada, com uma única chamada à IA", async () => {
    parse.mockResolvedValue({ parsed_output: { ...LIDA, numero: null } });
    const r = await enviar(foto(), "cupom.pdf");
    expect(r.status).toBe("error");
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it("foto ilegível → erro com dica, dados parciais registrados, nada salvo", async () => {
    parse.mockResolvedValue({ parsed_output: { ...LIDA, itens: [] } });
    const r = await enviar(foto(), "a.jpg");
    expect(r.error).toContain("bem iluminado");
    expect(upsertNota).not.toHaveBeenCalled();
    expect(recordNotaErro).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ parsed_partial: expect.objectContaining({ emitente: "MERCADO TESTE" }) })
    );
  });

  it("falha da API ou falta de chave → avisa que está indisponível", async () => {
    parse.mockRejectedValue(new Error("529"));
    expect((await enviar(foto(), "a.jpg")).error).toContain("indisponível");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect((await enviar(foto(), "a.jpg")).error).toContain("indisponível");
  });

  it("HEIC → pede JPG, sem chamar a IA", async () => {
    const r = await enviar(Buffer.from("\0\0\0\x18ftypheic\0\0\0\0", "latin1"), "a.heic");
    expect(r.error).toContain("JPG");
    expect(parse).not.toHaveBeenCalled();
  });
});
