"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  nota: {
    id: number;
    numero: string;
    emitente: string;
    dataEmissao: string;
    valorTotal: number;
    itensCount: number;
    userEmail: string;
  };
};

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export default function DeleteNotaModal({ nota }: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const fechar = () => {
    if (loading) return;
    setOpen(false);
    setError(null);
  };

  async function excluir() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/notas/${nota.id}`, { method: "DELETE" });
      // Sessão expirada: o middleware redireciona para /login em vez de responder 401.
      if (res.redirected) {
        setError("Sua sessão expirou. Entre de novo e tente outra vez.");
        return;
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? "Não consegui excluir a nota.");
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Sem conexão com o servidor. Tente de novo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Excluir esta nota e seus itens"
        style={{
          padding: "6px 10px",
          background: "transparent",
          color: "#ff7a59",
          border: "1px solid #2a312d",
          borderRadius: 6,
          fontSize: 12,
          cursor: "pointer",
        }}
      >
        Excluir
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Excluir nota"
          onKeyDown={(e) => e.key === "Escape" && fechar()}
          style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 14, zIndex: 9999 }}
        >
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)" }} onClick={fechar} />
          <div style={{ position: "relative", background: "#0d0f0e", padding: 18, borderRadius: 12, width: "100%", maxWidth: 380, border: "1px solid #2a312d", fontSize: 13 }}>
            <h3 style={{ margin: "0 0 10px", color: "#eef1ee" }}>Excluir esta nota?</h3>
            <div style={{ color: "#eef1ee", lineHeight: 1.6, wordBreak: "break-word" }}>
              <div>{nota.emitente}</div>
              <div>
                Nº {nota.numero} · {nota.dataEmissao} · {BRL.format(nota.valorTotal)}
              </div>
              <div style={{ color: "#8a9690" }}>De: {nota.userEmail}</div>
            </div>
            <p style={{ color: "#ff7a59", margin: "10px 0 14px" }}>
              A nota e {nota.itensCount === 1 ? "seu 1 item" : `seus ${nota.itensCount} itens`} serão
              apagados. Não dá para desfazer.
            </p>
            {error && (
              <div role="alert" style={{ color: "#ff7a59", marginBottom: 10 }}>
                {error}
              </div>
            )}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button
                type="button"
                autoFocus
                onClick={fechar}
                disabled={loading}
                style={{ padding: "8px 12px", borderRadius: 6, background: "transparent", color: "#8a9690", border: "1px solid #2a312d", cursor: "pointer" }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={excluir}
                disabled={loading}
                style={{ padding: "8px 12px", borderRadius: 6, background: "#ff7a59", color: "#0c0f0d", fontWeight: 700, border: "none", cursor: loading ? "wait" : "pointer" }}
              >
                {loading ? "Excluindo…" : "Excluir nota"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
