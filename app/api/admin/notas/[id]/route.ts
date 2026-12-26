import { NextResponse, type NextRequest } from "next/server";
import { auth, isAdminEmail, userIdFromSession } from "@/auth";
import { deleteNota } from "@/lib/db";

export const runtime = "nodejs";

export async function DELETE(
  _request: NextRequest,
  ctx: RouteContext<"/api/admin/notas/[id]">
) {
  const session = await auth();
  const adminId = userIdFromSession(session);
  if (!adminId) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (!isAdminEmail(session?.user?.email)) {
    return NextResponse.json({ error: "Só o admin pode excluir notas." }, { status: 403 });
  }

  const { id } = await ctx.params;
  if (!/^[1-9]\d{0,14}$/.test(id)) {
    return NextResponse.json({ error: "Nota inválida." }, { status: 400 });
  }

  try {
    if (!(await deleteNota(Number(id)))) {
      return NextResponse.json({ error: "Nota não encontrada. Atualize a página." }, { status: 404 });
    }
  } catch (err) {
    console.error(`[admin/notas] falha ao excluir nota ${id}:`, err);
    return NextResponse.json({ error: "Não consegui excluir a nota. Tente de novo." }, { status: 500 });
  }
  console.info(`[admin/notas] nota ${id} excluída pelo usuário ${adminId}`);
  return NextResponse.json({ status: "deleted" });
}
