import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { redirect } from "next/navigation";
import authConfig from "./auth.config";
import { canViewAsOwner, ensureUserByEmail, getUserById } from "@/lib/db";
import { isAdminEmail } from "@/lib/admin";
import { ADMIN_PASSWORD_PROVIDER_ID, authorizeAdminLogin } from "@/lib/adminLogin";

export { isAdminEmail };

declare module "@auth/core/jwt" {
  interface JWT {
    uid?: number;
  }
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  providers: [
    ...authConfig.providers,
    // Login alternativo por e-mail + senha, só para o admin (ver lib/adminLogin.ts).
    // Fica aqui e não em auth.config.ts porque usa node:crypto/redis (não é Edge-safe);
    // o middleware só precisa decodificar o JWT, não conhecer o provider.
    Credentials({
      id: ADMIN_PASSWORD_PROVIDER_ID,
      name: "Admin (usuário e senha)",
      credentials: {
        email: { label: "Usuário (e-mail)", type: "email" },
        password: { label: "Senha", type: "password" },
      },
      authorize: (credentials, request) => authorizeAdminLogin(credentials, request),
    }),
  ],
  callbacks: {
    async signIn({ user, profile }) {
      const email = (profile?.email ?? user?.email ?? "").toLowerCase();
      if (!email) return false;
      await ensureUserByEmail(email, profile?.name ?? user?.name ?? null);
      return true;
    },
    async jwt({ token }) {
      if (!token.uid && token.email) {
        token.uid = await ensureUserByEmail(token.email, token.name ?? null);
      }
      return token;
    },
    async session({ session, token }) {
      if (token.uid && session.user) {
        session.user.id = String(token.uid);
      }
      return session;
    },
  },
});

export function userIdFromSession(
  session: { user?: { id?: string | null } | null } | null
): number | null {
  const raw = session?.user?.id;
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function requireAdmin(): Promise<{ userId: number; email: string }> {
  const session = await auth();
  const userId = userIdFromSession(session);
  const email = session?.user?.email ?? null;
  if (!userId) redirect("/login");
  if (!isAdminEmail(email)) redirect("/dashboard");
  return { userId, email: email! };
}

export type ViewingAs = {
  ownerUserId: number;
  email: string;
  name: string | null;
};

/**
 * Resolves whose data the current request should read.
 * If ?owner=<id> is present and the viewer has share access, returns the
 * owner's id with a viewingAs banner descriptor. Otherwise returns the
 * viewer's own id. Throws via redirect on unauthorized owner param.
 */
export async function resolveDataOwner(
  ownerParam: string | undefined
): Promise<{ viewerId: number; dataUserId: number; viewingAs: ViewingAs | null }> {
  const session = await auth();
  const viewerId = userIdFromSession(session);
  const viewerEmail = session?.user?.email ?? null;
  if (!viewerId) redirect("/login");

  if (!ownerParam) {
    return { viewerId, dataUserId: viewerId, viewingAs: null };
  }

  const ownerId = Number(ownerParam);
  if (!Number.isFinite(ownerId) || ownerId <= 0 || ownerId === viewerId) {
    redirect("/dashboard");
  }
  if (!viewerEmail) redirect("/dashboard");
  const allowed = await canViewAsOwner(viewerEmail, ownerId);
  if (!allowed) redirect("/dashboard");
  const owner = await getUserById(ownerId);
  if (!owner) redirect("/dashboard");

  return {
    viewerId,
    dataUserId: ownerId,
    viewingAs: { ownerUserId: ownerId, email: owner.email, name: owner.name },
  };
}
