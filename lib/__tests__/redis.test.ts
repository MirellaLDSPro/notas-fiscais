import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { getRedis, redisCommand } from "@/lib/redis";

// Regressão: com REDIS_URL apontando para host inexistente, o node-redis
// reconectava para sempre e travava o login admin (~40s).

const original = process.env.REDIS_URL;

beforeEach(() => {
  globalThis.__redisPromise = undefined;
  globalThis.__redisRetryAt = undefined;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  process.env.REDIS_URL = original;
  globalThis.__redisPromise = undefined;
  globalThis.__redisRetryAt = undefined;
  vi.restoreAllMocks();
});

describe("getRedis", () => {
  it("sem REDIS_URL → null", async () => {
    delete process.env.REDIS_URL;
    expect(await getRedis()).toBeNull();
  });

  it("host inexistente → null rápido, e não tenta de novo logo em seguida", async () => {
    process.env.REDIS_URL = "redis://host-que-nao-existe.invalid:6379";
    const t0 = Date.now();
    expect(await getRedis()).toBeNull();
    expect(Date.now() - t0).toBeLessThan(7000);

    const t1 = Date.now();
    expect(await getRedis()).toBeNull();
    expect(Date.now() - t1).toBeLessThan(50);
  }, 10_000);
});

describe("redisCommand", () => {
  it("rejeita comando que não responde dentro do prazo", async () => {
    await expect(redisCommand(new Promise(() => {}), 50)).rejects.toThrow(/timeout/);
  });

  it("repassa o resultado quando responde a tempo", async () => {
    expect(await redisCommand(Promise.resolve(7), 50)).toBe(7);
  });
});
