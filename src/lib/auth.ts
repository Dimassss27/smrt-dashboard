import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { initials } from "@/lib/roles";
import type { UserProfile, UserRole } from "@/types";

export const SESSION_COOKIE = "smrt_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12;
const SCRYPT_N = 16384;

function getSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET belum diset (minimal 32 karakter) di .env.local");
  return secret;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64, { N: SCRYPT_N });
  return `scrypt$${SCRYPT_N}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  // Format baku: scrypt$N$salt$hash. Format manual "scrypt$salt$hash" dan "salt:hash" (N=16384) juga diterima.
  let n = String(SCRYPT_N);
  let saltHex: string | undefined;
  let hashHex: string | undefined;
  if (parts.length === 4 && parts[0] === "scrypt") [, n, saltHex, hashHex] = parts;
  else if (parts.length === 3 && parts[0] === "scrypt") [, saltHex, hashHex] = parts;
  else if (parts.length === 1 && stored.includes(":")) [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex || !/^[0-9a-f]+$/i.test(saltHex + hashHex) || !Number(n)) return false;
  const expected = Buffer.from(hashHex, "hex");
  if (!expected.length) return false;
  const actual = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length, { N: Number(n) });
  return timingSafeEqual(actual, expected);
}

function sign(payload: string): string {
  return createHmac("sha256", getSecret()).update(payload).digest("base64url");
}

export function createSessionToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS })
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function readToken(token: string | undefined): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (typeof data.uid !== "string" || typeof data.exp !== "number" || data.exp < Date.now() / 1000) return null;
    return data.uid;
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_TTL_SECONDS,
};

export function toProfile(u: { id: string; name: string; role: string; roleRef: { division: string } }): UserProfile {
  return {
    id: u.id,
    name: u.name,
    role: u.role as UserRole,
    division: u.roleRef.division,
    avatar: initials(u.name),
  };
}

// User saat ini dari cookie sesi; dicek ulang ke database sehingga akun nonaktif langsung ditolak.
export async function getCurrentUser() {
  const uid = readToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!uid) return null;
  const user = await prisma.user.findUnique({ where: { id: uid }, include: { roleRef: true } });
  return user && user.active ? user : null;
}

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Belum login");
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "it") throw new HttpError(403, "Hanya admin (divisi IT) yang boleh mengelola akun");
  return user;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// Mengembalikan Response error bila belum login / role tidak diizinkan, atau null bila lolos.
export async function guard(roles?: UserRole[]): Promise<Response | null> {
  try {
    const user = await requireUser();
    if (roles && !roles.includes(user.role as UserRole)) {
      return Response.json({ error: "Role Anda tidak punya akses ke fitur ini" }, { status: 403 });
    }
    return null;
  } catch (err) {
    return errorResponse(err);
  }
}

export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status });
  return Response.json({ error: "Database tidak dapat diakses" }, { status: 503 });
}
