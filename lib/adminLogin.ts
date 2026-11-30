import { createHash, timingSafeEqual } from "node:crypto";
import { isAdminEmail } from "./admin";
import { isValidPasswordHash, verifyPassword } from "./password";
import { getRedis, redisCommand } from "./redis";

// Login alternativo por usuário (e-mail) + senha, restrito a UM admin.
//
// Config (env):
//   ADMIN_LOGIN_EMAIL   e-mail do admin que pode usar este login. Precisa
//                       também estar em AUTH_ALLOWED_EMAILS.
//   ADMIN_PASSWORD_HASH hash scrypt gerado por `npx tsx scripts/hash-admin-password.ts`.
// Sem as duas, o login por senha fica desligado (formulário some e tudo é recusado).

export const ADMIN_PASSWORD_PROVIDER_ID = "admin-password";

type Env = Record<string, string | undefined>;

const MAX_EMAIL_LEN = 254;
const MAX_PASSWORD_LEN = 1024;

export const RATE_LIMIT_WINDOW_SECONDS = 15 * 60;
export const RATE_LIMIT_MAX_PER_IP = 5;
// Teto global: como só existe uma conta, limita também ataques distribuídos.
// Se estourar, o admin ainda entra pelo Google.
export const RATE_LIMIT_MAX_GLOBAL = 20;

function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (!email || email.length > MAX_EMAIL_LEN) return null;
  return email;
}

function configuredAdmin(env: Env): { email: string; hash: string } | null {
  const email = normalizeEmail(env.ADMIN_LOGIN_EMAIL);
  const hash = env.ADMIN_PASSWORD_HASH?.trim();
  if (!email || !hash || !isValidPasswordHash(hash)) return null;
  // Só admin pode logar por aqui: o e-mail configurado tem que estar na allowlist.
  if (!isAdminEmail(email, env)) return null;
  return { email, hash };
}

export function isAdminPasswordLoginEnabled(env: Env = process.env): boolean {
  return configuredAdmin(env) !== null;
}

function sameString(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Retorna o e-mail do admin se (e só se) e-mail e senha conferem.
 * O scrypt roda sempre que o recurso está configurado, mesmo com e-mail
 * errado, para não vazar por tempo de resposta se o e-mail é o do admin.
 */
export async function verifyAdminCredentials(
  rawEmail: unknown,
  rawPassword: unknown,
  env: Env = process.env
): Promise<string | null> {
  const admin = configuredAdmin(env);
  if (!admin) return null;
  const email = normalizeEmail(rawEmail) ?? "";
  const password = typeof rawPassword === "string" ? rawPassword : "";
  if (password.length > MAX_PASSWORD_LEN) return null;

  const passwordOk = password.length > 0 && (await verifyPassword(password, admin.hash));
  const emailOk = sameString(email, admin.email);
  return passwordOk && emailOk ? admin.email : null;
}

// ---- Limite de tentativas (Redis com fallback em memória) ----

declare global {
  // eslint-disable-next-line no-var
  var __adminLoginAttempts: Map<string, { count: number; resetAt: number }> | undefined;
}
const memAttempts = (globalThis.__adminLoginAttempts ??= new Map());

async function incr(key: string): Promise<number> {
  const r = await getRedis();
  if (r) {
    try {
      const n = await redisCommand(r.incr(key));
      if (n === 1) await redisCommand(r.expire(key, RATE_LIMIT_WINDOW_SECONDS));
      return n;
    } catch (err) {
      console.error("[adminLogin] redis incr falhou, usando memória:", err);
    }
  }
  const now = Date.now();
  const cur = memAttempts.get(key);
  if (!cur || cur.resetAt <= now) {
    memAttempts.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_SECONDS * 1000 });
    return 1;
  }
  cur.count += 1;
  return cur.count;
}

async function reset(key: string): Promise<void> {
  memAttempts.delete(key);
  const r = await getRedis();
  if (r) {
    try {
      await redisCommand(r.del(key));
    } catch (err) {
      console.error("[adminLogin] redis del falhou:", err);
    }
  }
}

export function clientIp(request: Request | undefined): string {
  const xff = request?.headers.get("x-forwarded-for");
  const first = xff?.split(",")[0]?.trim();
  return first || request?.headers.get("x-real-ip")?.trim() || "unknown";
}

const ipKey = (ip: string) => `admin-login:ip:${ip}`;
const GLOBAL_KEY = "admin-login:global";

/** Conta a tentativa e diz se ainda está dentro do limite. */
export async function consumeLoginAttempt(ip: string): Promise<boolean> {
  const [perIp, global] = await Promise.all([incr(ipKey(ip)), incr(GLOBAL_KEY)]);
  return perIp <= RATE_LIMIT_MAX_PER_IP && global <= RATE_LIMIT_MAX_GLOBAL;
}

/**
 * `authorize` do Credentials provider. Retorna o usuário (só o admin) ou null.
 * Mesma forma de user que o Google entrega, então os callbacks de auth.ts
 * (ensureUserByEmail → token.uid → session.user.id) criam a mesma sessão.
 */
export async function authorizeAdminLogin(
  credentials: Partial<Record<string, unknown>> | undefined,
  request: Request | undefined,
  env: Env = process.env
): Promise<{ id: string; email: string; name: null } | null> {
  if (!isAdminPasswordLoginEnabled(env)) return null;
  const ip = clientIp(request);
  // Limite checado ANTES do scrypt para não virar vetor de CPU.
  if (!(await consumeLoginAttempt(ip))) {
    console.warn("[adminLogin] limite de tentativas atingido");
    return null;
  }
  const email = await verifyAdminCredentials(credentials?.email, credentials?.password, env);
  if (!email) return null;
  await reset(ipKey(ip));
  return { id: email, email, name: null };
}
