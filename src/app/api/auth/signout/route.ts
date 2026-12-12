import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { getSessionUser, revokeCurrentSession, SESSION_COOKIE_NAME } from "@/lib/auth/session";

export async function POST() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  await revokeCurrentSession(env.DB);
  if (user) {
    await recordAudit(env.DB, {
      actorUserId: user.id,
      actorEmail: user.email,
      action: "sign_out",
      entityType: "session",
      entityId: user.id,
    });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
