import { describe, it, expect } from "vitest";
import { hashPassword, isValidPasswordHash, verifyPassword } from "@/lib/password";

describe("hashPassword / verifyPassword", () => {
  it("roundtrip: senha certa confere, errada não", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(await verifyPassword("correct horse battery staple", hash)).toBe(true);
    expect(await verifyPassword("correct horse battery stapl", hash)).toBe(false);
    expect(await verifyPassword("", hash)).toBe(false);
  });

  it("formato scrypt:N:r:p:salt:hash, sem '$' (o .env do Next expande $VAR)", async () => {
    const hash = await hashPassword("x".repeat(16));
    expect(hash).toMatch(/^scrypt:32768:8:1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/);
    expect(hash).not.toContain("$");
    expect(isValidPasswordHash(hash)).toBe(true);
  });

  it("salt aleatório: mesma senha gera hashes diferentes", async () => {
    expect(await hashPassword("mesma-senha")).not.toBe(await hashPassword("mesma-senha"));
  });

  it("hash malformado ou com parâmetros absurdos → false, sem lançar", async () => {
    const good = await hashPassword("senha");
    const [, , r, p, salt, key] = good.split(":");
    for (const bad of [
      "",
      "texto-puro",
      "$scrypt$ln=15$abc$def",
      `bcrypt:32768:${r}:${p}:${salt}:${key}`,
      `scrypt:1000:${r}:${p}:${salt}:${key}`, // N não é potência de 2
      `scrypt:${2 ** 24}:${r}:${p}:${salt}:${key}`, // N grande demais
      `scrypt:32768:${r}:${p}:${salt}`,
    ]) {
      expect(isValidPasswordHash(bad)).toBe(false);
      expect(await verifyPassword("senha", bad)).toBe(false);
    }
  });

  it("recusa gerar hash de senha vazia", async () => {
    await expect(hashPassword("")).rejects.toThrow();
  });
});
