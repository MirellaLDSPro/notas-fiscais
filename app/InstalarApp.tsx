"use client";

import { useState, useSyncExternalStore } from "react";
import { detectarPlataforma, modoInstalacao, type ModoInstalacao } from "@/lib/instalarApp";

const C = {
  panel: "#161a18",
  panel2: "#1d2320",
  line: "#2a312d",
  ink: "#eef1ee",
  muted: "#8a9690",
  accent: "#d4ff4f",
};

// Evento do Chrome no Android; ainda não está nos tipos do TypeScript.
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const CHAVE_DISPENSADO = "instalar-app-dispensado";

// O navegador avisa uma única vez por página, então o aviso fica guardado aqui e
// é dividido entre o cartão do painel e o item do menu.
let convite: BeforeInstallPromptEvent | null = null;
let instaladoAgora = false;
let dispensadoAgora = false;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

const plataformaAtual = () => detectarPlataforma(navigator.userAgent, navigator.maxTouchPoints);

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    if (plataformaAtual() !== "android") return; // no computador fica o padrão do navegador
    e.preventDefault();
    convite = e as BeforeInstallPromptEvent;
    avisar();
  });
  window.addEventListener("appinstalled", () => {
    convite = null;
    instaladoAgora = true;
    avisar();
  });
}

function assinar(f: () => void) {
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
  };
}

function lerModo(): ModoInstalacao {
  const instalado =
    instaladoAgora ||
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return modoInstalacao({ plataforma: plataformaAtual(), instalado, temConvite: convite !== null });
}

function lerDispensado(): boolean {
  if (dispensadoAgora) return true;
  try {
    return localStorage.getItem(CHAVE_DISPENSADO) !== null;
  } catch {
    return false; // armazenamento bloqueado: só mostra o cartão de novo
  }
}

function dispensar() {
  dispensadoAgora = true;
  try {
    localStorage.setItem(CHAVE_DISPENSADO, "1");
  } catch {
    // vale até recarregar a página
  }
  avisar();
}

async function instalar() {
  const e = convite;
  if (!e) return;
  convite = null; // cada aviso só abre o diálogo uma vez
  await e.prompt();
  const { outcome } = await e.userChoice;
  if (outcome === "accepted") instaladoAgora = true;
  avisar();
}

const useModo = () => useSyncExternalStore(assinar, lerModo, () => "oculto" as const);

function Instrucoes({ modo }: { modo: ModoInstalacao }) {
  const passos =
    modo === "instrucoes-ios"
      ? [
          "Abra este site no Safari.",
          "Toque em Compartilhar. Se não aparecer, está dentro do botão ···.",
          "Escolha “Adicionar à Tela de Início”.",
        ]
      : [
          "Abra este site no Chrome.",
          "Toque no menu ⋮, no canto da tela.",
          "Escolha “Adicionar à tela inicial” ou “Instalar app”.",
        ];
  return (
    <ol style={{ margin: "10px 0 0", paddingLeft: 20, fontSize: 13, lineHeight: 1.6, color: C.ink }}>
      {passos.map((p) => (
        <li key={p}>{p}</li>
      ))}
    </ol>
  );
}

/** Convite no painel. Some depois de instalar ou de tocar em "Agora não". */
export function CartaoInstalar() {
  const modo = useModo();
  const dispensado = useSyncExternalStore(assinar, lerDispensado, () => true);
  const [aberto, setAberto] = useState(false);
  if (modo === "oculto" || dispensado) return null;

  return (
    <div
      style={{
        background: C.panel,
        border: `1px solid ${C.line}`,
        borderLeft: `3px solid ${C.accent}`,
        borderRadius: 16,
        padding: 16,
        marginBottom: 20,
      }}
    >
      <div style={{ fontSize: 15, fontWeight: 600, color: C.ink }}>Tenha o painel na tela inicial</div>
      <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
        Abre como aplicativo, direto na hora de fotografar o cupom.
      </div>
      {aberto && modo !== "botao" && <Instrucoes modo={modo} />}
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        {(modo === "botao" || !aberto) && (
          <button
            type="button"
            onClick={() => (modo === "botao" ? instalar() : setAberto(true))}
            style={{
              minHeight: 44,
              padding: "0 16px",
              background: C.accent,
              color: "#0c0f0d",
              border: "none",
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {modo === "botao" ? "Instalar" : "Ver como"}
          </button>
        )}
        <button
          type="button"
          onClick={dispensar}
          style={{
            minHeight: 44,
            padding: "0 14px",
            background: "transparent",
            color: C.muted,
            border: `1px solid ${C.line}`,
            borderRadius: 8,
            fontSize: 13,
            cursor: "pointer",
          }}
        >
          {aberto && modo !== "botao" ? "Entendi" : "Agora não"}
        </button>
      </div>
    </div>
  );
}

/** Item fixo do menu, para quem dispensou o cartão e mudou de ideia. */
export function ItemMenuInstalar() {
  const modo = useModo();
  const [aberto, setAberto] = useState(false);
  if (modo === "oculto") return null;

  return (
    <div style={{ border: `1px solid ${C.line}`, borderRadius: 10, padding: "12px 14px" }}>
      <button
        type="button"
        aria-expanded={modo === "botao" ? undefined : aberto}
        onClick={() => (modo === "botao" ? instalar() : setAberto((v) => !v))}
        style={{
          display: "block",
          width: "100%",
          padding: 0,
          background: "transparent",
          border: "none",
          textAlign: "left",
          font: "inherit",
          color: C.ink,
          cursor: "pointer",
        }}
      >
        <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 2 }}>Instalar no celular</div>
        <div style={{ fontSize: 11, color: C.muted }}>Abrir pela tela inicial, como aplicativo</div>
      </button>
      {aberto && modo !== "botao" && <Instrucoes modo={modo} />}
    </div>
  );
}
