import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

// Formato: scrypt:<N>:<r>:<p>:<salt base64url>:<hash base64url>
// Sem "$" de propósito: o loader de .env do Next expande "$VAR", o que
// corromperia hashes no formato PHC ($scrypt$...) colados no .env.local.
const PREFIX = "scrypt";
const DEFAULT_N = 2 ** 15;
const DEFAULT_R = 8;
const DEFAULT_P = 1;
const KEYLEN = 64;
const SALT_BYTES = 16;
// Limite superior para parâmetros lidos do hash (evita config que trave o servidor).
const MAX_N = 2 ** 20;

function scrypt(password: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

function options(N: number, r: number, p: number): ScryptOptions {
  // maxmem padrão do Node (32 MiB) é exatamente 128*N*r para N=2^15,r=8 e estoura;
  // damos folga.
  return { N, r, p, maxmem: 256 * N * r };
}

export async function hashPassword(password: string): Promise<string> {
  if (!password) throw new Error("senha vazia");
  const salt = randomBytes(SALT_BYTES);
  const key = await scrypt(password, salt, KEYLEN, options(DEFAULT_N, DEFAULT_R, DEFAULT_P));
  return [
    PREFIX,
    DEFAULT_N,
    DEFAULT_R,
    DEFAULT_P,
    salt.toString("base64url"),
    key.toString("base64url"),
  ].join(":");
}

type Parsed = { N: number; r: number; p: number; salt: Buffer; key: Buffer };

function parse(stored: string): Parsed | null {
  const parts = stored.trim().split(":");
  if (parts.length !== 6 || parts[0] !== PREFIX) return null;
  const [N, r, p] = parts.slice(1, 4).map(Number);
  if (![N, r, p].every((n) => Number.isInteger(n) && n > 0)) return null;
  if (N > MAX_N || (N & (N - 1)) !== 0 || r > 32 || p > 16) return null;
  const salt = Buffer.from(parts[4], "base64url");
  const key = Buffer.from(parts[5], "base64url");
  if (salt.length < 8 || key.length < 16) return null;
  return { N, r, p, salt, key };
}

export function isValidPasswordHash(stored: string | null | undefined): boolean {
  return !!stored && parse(stored) !== null;
}

/** Compara em tempo constante. Hash malformado → false. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parse(stored);
  if (!parsed) return false;
  const candidate = await scrypt(password, parsed.salt, parsed.key.length, options(parsed.N, parsed.r, parsed.p));
  return timingSafeEqual(candidate, parsed.key);
}
