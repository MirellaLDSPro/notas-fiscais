import { describe, expect, it } from "vitest";
import { detectarPlataforma, modoInstalacao } from "@/lib/instalarApp";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

describe("detectarPlataforma", () => {
  it("reconhece iPhone e Android", () => {
    expect(detectarPlataforma(IPHONE, 5)).toBe("ios");
    expect(detectarPlataforma(ANDROID, 5)).toBe("android");
  });

  it("separa iPad (que se apresenta como Mac) de um Mac de verdade", () => {
    expect(detectarPlataforma(MAC, 5)).toBe("ios");
    expect(detectarPlataforma(MAC, 0)).toBe("outra");
  });
});

describe("modoInstalacao", () => {
  it("não oferece nada quando já está instalado ou no computador", () => {
    expect(modoInstalacao({ plataforma: "android", instalado: true, temConvite: true })).toBe("oculto");
    expect(modoInstalacao({ plataforma: "ios", instalado: true, temConvite: false })).toBe("oculto");
    expect(modoInstalacao({ plataforma: "outra", instalado: false, temConvite: true })).toBe("oculto");
  });

  it("no Android usa o botão nativo e, sem ele, mostra o passo a passo", () => {
    expect(modoInstalacao({ plataforma: "android", instalado: false, temConvite: true })).toBe("botao");
    expect(modoInstalacao({ plataforma: "android", instalado: false, temConvite: false })).toBe(
      "instrucoes-android",
    );
  });

  it("no iPhone sempre mostra o passo a passo", () => {
    expect(modoInstalacao({ plataforma: "ios", instalado: false, temConvite: false })).toBe("instrucoes-ios");
  });
});
