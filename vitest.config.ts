import { defineConfig } from "vitest/config";
import { resolve } from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    exclude: ["node_modules/**", ".next/**"],
    // next-auth (ESM) importa "next/server" sem extensão; inline faz o Vite resolver.
    server: { deps: { inline: ["next-auth"] } },
  },
  resolve: {
    alias: { "@": resolve(__dirname, ".") },
  },
});
