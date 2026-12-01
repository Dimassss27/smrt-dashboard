import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE, createSessionToken, hashPassword, sessionCookieOptions, toProfile, verifyPassword } from "@/lib/auth";

const MAX_ATTEMPTS = 5;
const LOCK_MS = 5 * 60 * 1000;
const attempts = new Map<string, { count: number; until: number }>();
const DUMMY_HASH = hashPassword("dummy-password-for-timing");

export async function POST(req: Request) {
  let body: { name?: unknown; password?: unknown; role?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Request tidak valid" }, { status: 400 });
  }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const key = name.toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  if (!name || !password || name.length > 128 || password.length > 200) {
    return Response.json({ error: "Nama dan password wajib diisi" }, { status: 400 });
  }

  const state = attempts.get(key);
  if (state && state.until > Date.now()) {
    return Response.json({ error: "Terlalu banyak percobaan gagal. Coba lagi beberapa menit lagi." }, { status: 429 });
  }

  let user;
  try {
    user = await prisma.user.findUnique({ where: { name }, include: { roleRef: true } });
  } catch {
    return Response.json({ error: "Database tidak dapat diakses" }, { status: 503 });
  }

  const valid = verifyPassword(password, user?.passwordHash ?? DUMMY_HASH) && !!user && user.active;
  if (!valid || !user) {
    const count = (state && state.until <= Date.now() && state.count < MAX_ATTEMPTS ? state.count : 0) + 1;
    attempts.set(key, { count, until: count >= MAX_ATTEMPTS ? Date.now() + LOCK_MS : 0 });
    return Response.json({ error: "Nama atau password salah" }, { status: 401 });
  }
  attempts.delete(key);

  if (typeof body.role === "string" && body.role !== user.role) {
    return Response.json({ error: "Akun ini bukan untuk divisi yang dipilih" }, { status: 403 });
  }

  (await cookies()).set(SESSION_COOKIE, createSessionToken(user.id), sessionCookieOptions);
  return Response.json({ user: toProfile(user) });
}
