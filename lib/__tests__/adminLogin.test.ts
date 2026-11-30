import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

vi.mock("@/lib/redis", () => ({
  getRedis: vi.fn(async () => null),
  redisCommand: <T,>(p: Promise<T>) => p,
}));

import { getRedis } from "@/lib/redis";
import { hashPassword } from "@/lib/password";
import {
  authorizeAdminLogin,
  clientIp,
  isAdminPasswordLoginEnabled,
  verifyAdminCredentials,
  RATE_LIMIT_MAX_GLOBAL,
  RATE_LIMIT_MAX_PER_IP,
} from "@/lib/adminLogin";

const ADMIN = "admin@example.com";
const OTHER_ADMIN = "outra-admin@example.com";
const PASSWORD = "senha-forte-do-admin";

let env: Record<string, string | undefined>;

function req(ip = "1.2.3.4") {
  return new Request("http://t/api/auth/callback/admin-password", {
    method: "POST",
    headers: { "x-forwarded-for": `${ip}, 10.0.0.1` },
  });
}

beforeAll(async () => {
  const hash = await hashPassword(PASSWORD);
  env = {
    AUTH_ALLOWED_EMAILS: `${ADMIN}, ${OTHER_ADMIN}`,
    ADMIN_LOGIN_EMAIL: ADMIN,
    ADMIN_PASSWORD_HASH: hash,
  };
});

beforeEach(() => {
  globalThis.__adminLoginAttempts?.clear();
  vi.mocked(getRedis).mockResolvedValue(null);
});

describe("isAdminPasswordLoginEnabled", () => {
  it("ligado só com e-mail + hash válido + e-mail na allowlist", () => {
    expect(isAdminPasswordLoginEnabled(env)).toBe(true);
    expect(isAdminPasswordLoginEnabled({ ...env, ADMIN_PASSWORD_HASH: undefined })).toBe(false);
    expect(isAdminPasswordLoginEnabled({ ...env, ADMIN_LOGIN_EMAIL: "" })).toBe(false);
    expect(isAdminPasswordLoginEnabled({ ...env, ADMIN_PASSWORD_HASH: "senha-em-texto-puro" })).toBe(false);
    expect(isAdminPasswordLoginEnabled({ ...env, AUTH_ALLOWED_EMAILS: OTHER_ADMIN })).toBe(false);
  });
});

describe("verifyAdminCredentials", () => {
  it("admin com senha certa → e-mail normalizado", async () => {
    expect(await verifyAdminCredentials(ADMIN, PASSWORD, env)).toBe(ADMIN);
    expect(await verifyAdminCredentials("  Admin@Example.COM ", PASSWORD, env)).toBe(ADMIN);
  });

  it("senha errada → null", async () => {
    expect(await verifyAdminCredentials(ADMIN, PASSWORD + "x", env)).toBeNull();
    expect(await verifyAdminCredentials(ADMIN, "", env)).toBeNull();
  });

  it("não-admin com a senha do admin → null", async () => {
    expect(await verifyAdminCredentials("qualquer@example.com", PASSWORD, env)).toBeNull();
  });

  it("outro admin da allowlist (não é o ADMIN_LOGIN_EMAIL) → null", async () => {
    expect(await verifyAdminCredentials(OTHER_ADMIN, PASSWORD, env)).toBeNull();
  });

  it("ADMIN_LOGIN_EMAIL fora da allowlist → recusa mesmo com credencial certa", async () => {
    expect(
      await verifyAdminCredentials(ADMIN, PASSWORD, { ...env, AUTH_ALLOWED_EMAILS: OTHER_ADMIN })
    ).toBeNull();
  });

  it("entradas de tipo errado ou gigantes → null", async () => {
    expect(await verifyAdminCredentials(undefined, PASSWORD, env)).toBeNull();
    expect(await verifyAdminCredentials(ADMIN, 123, env)).toBeNull();
    expect(await verifyAdminCredentials(ADMIN, "a".repeat(2000), env)).toBeNull();
  });
});

describe("authorizeAdminLogin", () => {
  it("sucesso devolve o mesmo formato de user do Google (id/email)", async () => {
    expect(await authorizeAdminLogin({ email: ADMIN, password: PASSWORD }, req(), env)).toEqual({
      id: ADMIN,
      email: ADMIN,
      name: null,
    });
  });

  it("desligado (sem config) → null", async () => {
    expect(await authorizeAdminLogin({ email: ADMIN, password: PASSWORD }, req(), {})).toBeNull();
  });

  it(`bloqueia o IP após ${RATE_LIMIT_MAX_PER_IP} tentativas, mesmo com senha certa`, async () => {
    for (let i = 0; i < RATE_LIMIT_MAX_PER_IP; i++) {
      expect(await authorizeAdminLogin({ email: ADMIN, password: "errada" }, req(), env)).toBeNull();
    }
    expect(await authorizeAdminLogin({ email: ADMIN, password: PASSWORD }, req(), env)).toBeNull();
    // Outro IP segue liberado.
    expect(await authorizeAdminLogin({ email: ADMIN, password: PASSWORD }, req("5.6.7.8"), env)).not.toBeNull();
  });

  it("sucesso zera o contador do IP", async () => {
    for (let i = 0; i < RATE_LIMIT_MAX_PER_IP - 1; i++) {
      await authorizeAdminLogin({ email: ADMIN, password: "errada" }, req(), env);
    }
    expect(await authorizeAdminLogin({ email: ADMIN, password: PASSWORD }, req(), env)).not.toBeNull();
    for (let i = 0; i < RATE_LIMIT_MAX_PER_IP - 1; i++) {
      await authorizeAdminLogin({ email: ADMIN, password: "errada" }, req(), env);
    }
    expect(await authorizeAdminLogin({ email: ADMIN, password: PASSWORD }, req(), env)).not.toBeNull();
  });

  it(`teto global de ${RATE_LIMIT_MAX_GLOBAL} tentativas cobre IPs distribuídos`, async () => {
    for (let i = 0; i < RATE_LIMIT_MAX_GLOBAL; i++) {
      await authorizeAdminLogin({ email: ADMIN, password: "errada" }, req(`9.9.9.${i}`), env);
    }
    expect(await authorizeAdminLogin({ email: ADMIN, password: PASSWORD }, req("8.8.8.8"), env)).toBeNull();
  });

  it("usa Redis quando disponível (INCR + EXPIRE na 1ª tentativa)", async () => {
    const store = new Map<string, number>();
    const fake = {
      incr: vi.fn(async (k: string) => {
        const n = (store.get(k) ?? 0) + 1;
        store.set(k, n);
        return n;
      }),
      expire: vi.fn(async () => 1),
      del: vi.fn(async (k: string) => (store.delete(k) ? 1 : 0)),
    };
    vi.mocked(getRedis).mockResolvedValue(fake as never);

    await authorizeAdminLogin({ email: ADMIN, password: "errada" }, req(), env);
    expect(fake.incr).toHaveBeenCalledWith("admin-login:ip:1.2.3.4");
    expect(fake.incr).toHaveBeenCalledWith("admin-login:global");
    expect(fake.expire).toHaveBeenCalledWith("admin-login:ip:1.2.3.4", 15 * 60);

    await authorizeAdminLogin({ email: ADMIN, password: PASSWORD }, req(), env);
    expect(fake.del).toHaveBeenCalledWith("admin-login:ip:1.2.3.4");
    expect(globalThis.__adminLoginAttempts?.size ?? 0).toBe(0);
  });
});

describe("clientIp", () => {
  it("primeiro IP do x-forwarded-for, depois x-real-ip, senão 'unknown'", () => {
    expect(clientIp(req("1.1.1.1"))).toBe("1.1.1.1");
    expect(clientIp(new Request("http://t", { headers: { "x-real-ip": "2.2.2.2" } }))).toBe("2.2.2.2");
    expect(clientIp(new Request("http://t"))).toBe("unknown");
    expect(clientIp(undefined)).toBe("unknown");
  });
});
