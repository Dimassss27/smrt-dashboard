import { getCurrentUser, toProfile } from "@/lib/auth";

export async function GET() {
  try {
    const user = await getCurrentUser();
    return Response.json({ user: user ? toProfile(user) : null });
  } catch {
    return Response.json({ error: "Database tidak dapat diakses" }, { status: 503 });
  }
}
