import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Menu from "./Menu";
import { auth, isAdminEmail, signOut, userIdFromSession } from "@/auth";
import { listOwnersSharingWith } from "@/lib/db";
import AnalyticsClient from './AnalyticsClient';
import { getFeatureFlags } from "@/lib/featureFlags";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Painel NFC-e",
  description: "Dashboard de cupons fiscais (NFC-e) com upload de PDF.",
  // Instalado no iPhone: abre sem a barra do Safari e com a barra de status escura.
  appleWebApp: { capable: true, title: "Painel NFC-e", statusBarStyle: "black" },
};

export const viewport: Viewport = {
  themeColor: "#0d0f0e",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await auth();
  const sharedWithMe = session?.user?.email
    ? await listOwnersSharingWith(session.user.email)
    : [];
  const isAdmin = isAdminEmail(session?.user?.email);
  const userId = userIdFromSession(session);
  const flags = await getFeatureFlags(session?.user?.email, userId);

  async function logout() {
    "use server";
    await signOut({ redirectTo: "/" });
  }

  return (
    <html lang="pt-BR" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body
        suppressHydrationWarning
        style={{ margin: 0, background: "#0d0f0e" }}
      >
        {session?.user && (
          <Menu
            userEmail={session.user.email ?? null}
            logoutAction={logout}
            sharedWithMe={sharedWithMe}
            isAdmin={isAdmin}
            flags={flags}
          />
        )}
        {children}
        <AnalyticsClient />
      </body>
    </html>
  );
}
