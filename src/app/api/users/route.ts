import { prisma } from "@/lib/prisma";
import { errorResponse, hashPassword, requireAdmin } from "@/lib/auth";
import { isRole } from "@/lib/roles";
import { publicUserSelect, toPublicUser } from "@/lib/user-public";

export async function GET() {
  try {
    await requireAdmin();
    const rows = await prisma.user.findMany({ select: publicUserSelect, orderBy: [{ role: "asc" }, { name: "asc" }] });
    return Response.json({ users: rows.map(toPublicUser) });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    await requireAdmin();
    const body = await req.json().catch(() => null);
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!name || name.length > 128) return Response.json({ error: "Nama wajib diisi (maks 128 karakter)" }, { status: 400 });
    if (password.length < 8 || password.length > 200) return Response.json({ error: "Password minimal 8 karakter" }, { status: 400 });
    const role: unknown = body?.role;
    if (!isRole(role)) return Response.json({ error: "Role tidak valid" }, { status: 400 });

    const exists = await prisma.user.findUnique({ where: { name }, select: { id: true } });
    if (exists) return Response.json({ error: "Nama sudah dipakai" }, { status: 409 });

    const user = await prisma.user.create({
      data: { name, role, passwordHash: hashPassword(password) },
      select: publicUserSelect,
    });
    return Response.json({ user: toPublicUser(user) }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
