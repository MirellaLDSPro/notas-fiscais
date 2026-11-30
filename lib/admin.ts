// Noção de "admin" do app: e-mails listados em AUTH_ALLOWED_EMAILS.
// Fica fora de auth.ts para poder ser usado por módulos que o próprio auth.ts importa.

type Env = Record<string, string | undefined>;

function adminAllowlist(env: Env): Set<string> {
  const raw = env.AUTH_ALLOWED_EMAILS ?? "";
  return new Set(
    raw
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isAdminEmail(email: string | null | undefined, env: Env = process.env): boolean {
  if (!email) return false;
  return adminAllowlist(env).has(email.trim().toLowerCase());
}
