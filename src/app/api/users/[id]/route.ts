import { prisma } from "@/lib/prisma";
import { errorResponse, hashPassword, requireAdmin } from "@/lib/auth";
import { isRole } from "@/lib/roles";
import { publicUserSelect, toPublicUser } from "@/lib/user-public";

async function otherActiveAdmins(excludeId: string) {
  return prisma.user.count({ where: { role: "it", active: true, id: { not: excludeId } } });
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin();
    const { id } = await ctx.params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return Response.json({ error: "Request tidak valid" }, { status: 400 });

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return Response.json({ error: "User tidak ditemukan" }, { status: 404 });

    const data: Record<string, unknown> = {};
    if (body.name !== undefined) {
      if (typeof body.name !== "string" || !body.name.trim() || body.name.length > 128) {
        return Response.json({ error: "Nama tidak valid" }, { status: 400 });
      }
      data.name = body.name.trim();
    }
    if (body.role !== undefined) {
      const newRole: unknown = body.role;
      if (!isRole(newRole)) return Response.json({ error: "Role tidak valid" }, { status: 400 });
      data.role = newRole;
    }
    if (body.active !== undefined) {
      if (typeof body.active !== "boolean") return Response.json({ error: "Status tidak valid" }, { status: 400 });
      data.active = body.active;
    }
    if (body.password !== undefined) {
      if (typeof body.password !== "string" || body.password.length < 8 || body.password.length > 200) {
        return Response.json({ error: "Password minimal 8 karakter" }, { status: 400 });
      }
      data.passwordHash = hashPassword(body.password);
    }

    const losesAdmin = target.role === "it" && target.active && (data.role !== undefined && data.role !== "it" || data.active === false);
    if (losesAdmin && (await otherActiveAdmins(id)) === 0) {
      return Response.json({ error: "Harus tersisa minimal satu admin IT aktif" }, { status: 400 });
    }
    if (id === admin.id && data.active === false) {
      return Response.json({ error: "Tidak bisa menonaktifkan akun sendiri" }, { status: 400 });
    }

    const user = await prisma.user.update({ where: { id }, data, select: publicUserSelect });
    return Response.json({ user: toPublicUser(user) });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin();
    const { id } = await ctx.params;
    if (id === admin.id) return Response.json({ error: "Tidak bisa menghapus akun sendiri" }, { status: 400 });

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return Response.json({ error: "User tidak ditemukan" }, { status: 404 });
    if (target.role === "it" && target.active && (await otherActiveAdmins(id)) === 0) {
      return Response.json({ error: "Harus tersisa minimal satu admin IT aktif" }, { status: 400 });
    }

    await prisma.user.delete({ where: { id } });
    await prisma.chatSession.deleteMany({ where: { userId: id } });
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
