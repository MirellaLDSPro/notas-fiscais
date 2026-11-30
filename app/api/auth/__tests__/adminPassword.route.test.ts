import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// Exercita o fluxo real do Auth.js (CSRF → callback do Credentials → cookie de
// sessão → /api/auth/session) com o banco mockado.

vi.hoisted(() => {
  process.env.AUTH_SECRET = "test-secret-".padEnd(48, "x");
  process.env.AUTH_TRUST_HOST = "true";
  process.env.AUTH_URL = "http://localhost:3000";
  process.env.AUTH_GOOGLE_ID = "test";
  process.env.AUTH_GOOGLE_SECRET = "test";
  process.env.AUTH_ALLOWED_EMAILS = "admin@example.com,outra@example.com";
  process.env.ADMIN_LOGIN_EMAIL = "admin@example.com";
  delete process.env.REDIS_URL;
});

vi.mock("@/lib/db", () => ({
  ensureUserByEmail: vi.fn(async () => 42),
  canViewAsOwner: vi.fn(),
  getUserById: vi.fn(),
}));

import { handlers } from "@/auth";
import { ensureUserByEmail } from "@/lib/db";
import { hashPassword } from "@/lib/password";

const BASE = "http://localhost:3000/api/auth";
const PASSWORD = "senha-forte-do-admin";

function cookiesFrom(res: Response): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(";");
    const i = pair.indexOf("=");
    out[pair.slice(0, i)] = pair.slice(i + 1);
  }
  return out;
}

const cookieHeader = (c: Record<string, string>) =>
  Object.entries(c)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");

async function login(email: string, password: string) {
  const csrfRes = await handlers.GET(new NextRequest(`${BASE}/csrf`));
  const { csrfToken } = await csrfRes.json();
  const jar = cookiesFrom(csrfRes);
  const res = await handlers.POST(
    new NextRequest(`${BASE}/callback/admin-password`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: cookieHeader(jar),
        "x-forwarded-for": "203.0.113.7",
      },
      body: new URLSearchParams({ email, password, csrfToken, callbackUrl: "/dashboard" }),
    })
  );
  return { res, jar: { ...jar, ...cookiesFrom(res) } };
}

beforeAll(async () => {
  process.env.ADMIN_PASSWORD_HASH = await hashPassword(PASSWORD);
});

beforeEach(() => {
  globalThis.__adminLoginAttempts?.clear();
  vi.mocked(ensureUserByEmail).mockClear();
});

describe("login admin por usuário e senha (Auth.js)", () => {
  it("admin entra e recebe a mesma sessão do login Google (user.id = id do banco)", async () => {
    const { res, jar } = await login("admin@example.com", PASSWORD);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("http://localhost:3000/dashboard");
    expect(jar["authjs.session-token"]).toBeTruthy();
    expect(ensureUserByEmail).toHaveBeenCalledWith("admin@example.com", null);

    const sessionRes = await handlers.GET(
      new NextRequest(`${BASE}/session`, { headers: { cookie: cookieHeader(jar) } })
    );
    const session = await sessionRes.json();
    expect(session.user.email).toBe("admin@example.com");
    expect(session.user.id).toBe("42");
  });

  it("senha errada → volta para /login com erro genérico, sem sessão", async () => {
    const { res, jar } = await login("admin@example.com", "errada");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toMatch(/\/login\?error=CredentialsSignin/);
    expect(jar["authjs.session-token"]).toBeUndefined();
    expect(ensureUserByEmail).not.toHaveBeenCalled();
  });

  it("não-admin (mesmo com a senha do admin) é recusado", async () => {
    for (const email of ["qualquer@example.com", "outra@example.com"]) {
      const { res, jar } = await login(email, PASSWORD);
      expect(res.headers.get("location")).toMatch(/\/login\?error=CredentialsSignin/);
      expect(jar["authjs.session-token"]).toBeUndefined();
    }
    expect(ensureUserByEmail).not.toHaveBeenCalled();
  });

  it("provider do Google continua registrado", async () => {
    const res = await handlers.GET(new NextRequest(`${BASE}/providers`));
    const providers = await res.json();
    expect(Object.keys(providers).sort()).toEqual(["admin-password", "google"]);
  });
});
