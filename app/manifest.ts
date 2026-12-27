import type { MetadataRoute } from "next";

// Permite instalar o site na tela inicial do celular. O arquivo é servido em
// /manifest.webmanifest, que precisa ficar fora do login (ver matcher do middleware.ts):
// o navegador busca o manifesto sem enviar cookies.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Painel NFC-e",
    short_name: "Painel NFC-e",
    description: "Fotografe seus cupons fiscais e veja para onde vai seu dinheiro.",
    lang: "pt-BR",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#0d0f0e",
    theme_color: "#0d0f0e",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      // O desenho cabe na área segura, então o mesmo arquivo serve para o recorte do Android.
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
