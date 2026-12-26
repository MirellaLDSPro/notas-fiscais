import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const sessao = vi.hoisted(() => ({ atual: null as null | { user: { id: string; email: string } } }));
vi.mock("@/auth", () => ({
  auth: vi.fn(async () => sessao.atual),
  userIdFromSession: (s: typeof sessao.atual) => (s ? Number(s.user.id) : null),
  isAdminEmail: (e: string) => e === "admin@example.com",
}));
vi.mock("@/lib/db", () => ({ deleteNota: vi.fn() }));

import { DELETE } from "@/app/api/admin/notas/[id]/route";
import { deleteNota } from "@/lib/db";

const excluir = (id: string) =>
  DELETE(new NextRequest(`http://t/api/admin/notas/${id}`, { method: "DELETE" }), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  sessao.atual = { user: { id: "1", email: "admin@example.com" } };
  vi.mocked(deleteNota).mockResolvedValue(true);
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("DELETE /api/admin/notas/[id]", () => {
  it("admin exclui só a nota pedida", async () => {
    expect((await excluir("42")).status).toBe(200);
    expect(deleteNota).toHaveBeenCalledTimes(1);
    expect(deleteNota).toHaveBeenCalledWith(42);
  });

  it("sem sessão → 401; não-admin → 403; nada é apagado", async () => {
    sessao.atual = null;
    expect((await excluir("42")).status).toBe(401);
    sessao.atual = { user: { id: "2", email: "outra@example.com" } };
    expect((await excluir("42")).status).toBe(403);
    expect(deleteNota).not.toHaveBeenCalled();
  });

  it("id inválido → 400, sem tocar no banco", async () => {
    for (const id of ["0", "-1", "abc", "1.5", "1e3", "42 OR 1=1"]) {
      expect((await excluir(id)).status).toBe(400);
    }
    expect(deleteNota).not.toHaveBeenCalled();
  });

  it("nota inexistente → 404; falha no banco → 500 sem vazar detalhe", async () => {
    vi.mocked(deleteNota).mockResolvedValue(false);
    expect((await excluir("42")).status).toBe(404);
    vi.mocked(deleteNota).mockRejectedValue(new Error("senha do banco"));
    const res = await excluir("42");
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("senha");
  });
});
