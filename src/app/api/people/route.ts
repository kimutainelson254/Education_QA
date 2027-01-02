import { NextResponse } from "next/server";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { invitations, notificationDeliveryLog, sessions, users } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { getAllSettings } from "@/lib/settings/store";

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

  const [userRows, inviteRows, sessionRows, inviteDeliveryRows, settingsRes] = await Promise.all([
    db.select().from(users).orderBy(desc(users.createdAt)),
    db
      .select()
      .from(invitations)
      .where(isNull(invitations.acceptedAt))
      .orderBy(desc(invitations.createdAt)),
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
    db
      .select({
        recipientEmail: notificationDeliveryLog.recipientEmail,
        status: notificationDeliveryLog.status,
        errorMessage: notificationDeliveryLog.errorMessage,
        createdAt: notificationDeliveryLog.createdAt,
        sentAt: notificationDeliveryLog.sentAt,
      })
      .from(notificationDeliveryLog)
      .where(eq(notificationDeliveryLog.reminderType, "invitation_email"))
      .orderBy(desc(notificationDeliveryLog.createdAt)),
    getAllSettings(env.DB),
  ]);

  const latestInviteEmailByRecipient = new Map<
    string,
    { status: string; errorMessage: string | null; at: string }
  >();
  for (const log of inviteDeliveryRows) {
    const key = log.recipientEmail.trim().toLowerCase();
    if (!latestInviteEmailByRecipient.has(key)) {
      latestInviteEmailByRecipient.set(key, {
        status: log.status,
        errorMessage: log.errorMessage,
        at: log.sentAt || log.createdAt,
      });
    }
  }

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

  const bootstrapEmail = (env.ADMIN_BOOTSTRAP_EMAIL || "").trim().toLowerCase();
  const normalizedUsers = userRows.map((u) => ({
    ...u,
    isProtectedOwner: Boolean(bootstrapEmail && u.email.trim().toLowerCase() === bootstrapEmail),
    activeSessions: devicesByUser[u.id] || [],
  }));

  const normalizedInvites = inviteRows.map((inv) => {
    let inviteState = "Pending";
    if (inv.acceptedAt) inviteState = "Accepted";
    else if (inv.cancelledAt) inviteState = "Cancelled";
    else if (inv.expiresAt <= nowIso) inviteState = "Expired";
    const latestEmail = latestInviteEmailByRecipient.get(inv.email.trim().toLowerCase());
    return {
      ...inv,
      state: inviteState,
      lastEmailStatus: latestEmail?.status || null,
      lastEmailAt: latestEmail?.at || null,
      lastEmailError: latestEmail?.errorMessage || null,
    };
  });

  return NextResponse.json({
    users: normalizedUsers,
    invitations: normalizedInvites,
    mailerConfigured: Boolean(env.MAILER_URL && env.MAILER_KEY),
    sectionOptions: settingsRes.values.sections || [],
    campusOptions: (settingsRes.values.campuses || []).map((c) => c.name),
  });
}
