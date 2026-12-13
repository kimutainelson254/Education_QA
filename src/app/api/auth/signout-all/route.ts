import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import {
  getSessionUser,
  revokeAllSessionsForUser,
  ROLE_PREVIEW_COOKIE,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";

export async function POST() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const revokedCount = await revokeAllSessionsForUser(env.DB, user.id);
  await recordAudit(env.DB, {
    actorUserId: user.id,
    actorEmail: user.email,
    action: "sign_out_all",
    entityType: "session",
    entityId: user.id,
    newValue: { revokedSessions: revokedCount },
  });

  const res = NextResponse.json({ ok: true, revokedSessions: revokedCount });
  res.cookies.delete(SESSION_COOKIE_NAME);
  res.cookies.delete(ROLE_PREVIEW_COOKIE);
  return res;
}
