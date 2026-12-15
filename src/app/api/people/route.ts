import { NextResponse } from "next/server";
import { and, desc, gt, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { invitations, sessions, users } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { requireAuthorizedUser } from "@/lib/auth/permissions";

export async function GET() {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "people.manage");
  if ("response" in auth) return auth.response;
  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "People & Access is reserved for the Head of QA." },
      { status: 403 }
    );
  }

  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();

  const [userRows, inviteRows, sessionRows] = await Promise.all([
    db.select().from(users).orderBy(desc(users.createdAt)),
    db.select().from(invitations).orderBy(desc(invitations.createdAt)),
    db
      .select({
        id: sessions.id,
        userId: sessions.userId,
        userAgent: sessions.userAgent,
        ipHint: sessions.ipHint,
        createdAt: sessions.createdAt,
        lastSeenAt: sessions.lastSeenAt,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .where(and(isNull(sessions.revokedAt), gt(sessions.expiresAt, nowIso))),
  ]);

  const devicesByUser: Record<
    string,
    Array<{ id: string; userAgent: string | null; ipHint: string | null; lastSeenAt: string }>
  > = {};

  for (const s of sessionRows) {
    if (!devicesByUser[s.userId]) devicesByUser[s.userId] = [];
    devicesByUser[s.userId].push({
      id: s.id.slice(0, 8),
      userAgent: s.userAgent,
      ipHint: s.ipHint,
      lastSeenAt: s.lastSeenAt,
    });
  }

  const normalizedUsers = userRows.map((u) => ({
    ...u,
    activeSessions: devicesByUser[u.id] || [],
  }));

  const normalizedInvites = inviteRows.map((inv) => {
    let inviteState = "Pending";
    if (inv.acceptedAt) inviteState = "Accepted";
    else if (inv.cancelledAt) inviteState = "Cancelled";
    else if (inv.expiresAt <= nowIso) inviteState = "Expired";
    return { ...inv, state: inviteState };
  });

  return NextResponse.json({
    users: normalizedUsers,
    invitations: normalizedInvites,
    mailerConfigured: Boolean(env.MAILER_URL && env.MAILER_KEY),
  });
}
