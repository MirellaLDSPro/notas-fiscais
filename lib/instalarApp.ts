// Decide como oferecer a instalação do site na tela inicial. Sem DOM, para testar.

export type Plataforma = "ios" | "android" | "outra";
export type ModoInstalacao = "oculto" | "botao" | "instrucoes-ios" | "instrucoes-android";

export function detectarPlataforma(userAgent: string, maxTouchPoints: number): Plataforma {
  if (/iPhone|iPad|iPod/.test(userAgent)) return "ios";
  // O iPad se apresenta como Mac; o que o entrega é a tela de toque.
  if (/Macintosh/.test(userAgent) && maxTouchPoints > 1) return "ios";
  if (/Android/.test(userAgent)) return "android";
  return "outra";
}

export function modoInstalacao(estado: {
  plataforma: Plataforma;
  instalado: boolean;
  /** O navegador já liberou o diálogo nativo de instalação (só Android). */
  temConvite: boolean;
}): ModoInstalacao {
  if (estado.instalado || estado.plataforma === "outra") return "oculto";
  if (estado.plataforma === "ios") return "instrucoes-ios";
  return estado.temConvite ? "botao" : "instrucoes-android";
}
