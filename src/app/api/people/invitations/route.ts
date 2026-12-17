import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { invitations, users } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { ALL_VALID_USER_ROLES, isSchoolLeaderRole } from "@/lib/settings/defaults";
import { getSettingValue } from "@/lib/settings/store";
import { sendInvitationEmail, sendTestMailerEmail } from "@/lib/notifications/service";

const CreateInviteSchema = z.object({
  email: z.string().trim().email("Enter a valid Google email address.").transform((v) => v.toLowerCase()),
  name: z.string().trim().min(2, "Enter the person's full name.").max(120),
  role: z.enum(ALL_VALID_USER_ROLES),
  section: z.string().trim().max(80).optional().default(""),
  sectionHead: z.boolean().optional().default(false),
  campusScope: z.string().trim().max(120).optional().default(""),
  dailyTarget: z.coerce.number().int().min(0).max(20).optional(),
});

const UpdateInviteSchema = z.discriminatedUnion("action", [
  z.object({
    id: z.string().trim().min(1),
    action: z.enum(["resend", "cancel"]),
  }),
  z.object({
    action: z.literal("resend_pending"),
  }),
  z.object({
    action: z.literal("test_email"),
  }),
]);

function buildInviteSignInUrl(origin: string, email: string): string {
  return `${origin}/api/auth/google?login_hint=${encodeURIComponent(email.trim().toLowerCase())}`;
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "people.manage");
  if ("response" in auth) return auth.response;
  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "People & Access is reserved for the Head of QA." },
      { status: 403 }
    );
  }

  if (env.AUTH_LIMITER) {
    const { success } = await env.AUTH_LIMITER.limit({ key: `invite:${auth.user.id}` });
    if (!success) {
      return NextResponse.json(
        { error: "Too many invitations sent in a short window. Wait one minute and try again." },
        { status: 429 }
      );
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = CreateInviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid invitation fields." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const db = getDb(env.DB);
  const existingUsers = await db
    .select({ id: users.id, status: users.status })
    .from(users)
    .where(eq(users.email, data.email))
    .limit(1);

  if (existingUsers[0]) {
    return NextResponse.json(
      {
        error: `An account for ${data.email} already exists (${existingUsers[0].status}). Update their record directly in the directory below.`,
      },
      { status: 409 }
    );
  }

  const thresholds = await getSettingValue(env.DB, "thresholds");
  const expiryDays = thresholds.inviteExpiryDays || 7;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + expiryDays * 24 * 60 * 60 * 1000).toISOString();
  const nowIso = now.toISOString();

  // Cancel any earlier open invitations for the same email so only one invite stays active
  await db
    .update(invitations)
    .set({ cancelledAt: nowIso })
    .where(
      and(
        eq(invitations.email, data.email),
        isNull(invitations.acceptedAt),
        isNull(invitations.cancelledAt)
      )
    );

  const invId = crypto.randomUUID();
  const dailyTarget =
    data.dailyTarget ??
    (data.role === "HOD" || data.role === "QUASO"
      ? thresholds.lessonsPerDay || 3
      : isSchoolLeaderRole(data.role)
        ? 1
        : 0);

  const sectionApplies = data.role === "QUASO" || data.role === "Principal / Headteacher";
  const cleanSection = sectionApplies ? data.section || null : null;
  const cleanSectionHead = data.role === "QUASO" ? data.sectionHead : false;

  await db.insert(invitations).values({
    id: invId,
    email: data.email,
    name: data.name,
    role: data.role,
    section: cleanSection,
    sectionHead: cleanSectionHead,
    campusScope: data.campusScope || null,
    dailyTarget,
    tokenHash: null,
    invitedBy: auth.user.email,
    expiresAt,
    acceptedAt: null,
    cancelledAt: null,
    createdAt: nowIso,
  });

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "invite_created",
    entityType: "invitation",
    entityId: invId,
    newValue: {
      email: data.email,
      name: data.name,
      role: data.role,
      section: cleanSection,
      sectionHead: cleanSectionHead,
      campusScope: data.campusScope || null,
      dailyTarget,
      expiresAt,
    },
  });

  const signInUrl = buildInviteSignInUrl(new URL(request.url).origin, data.email);
  const delivery = await sendInvitationEmail(env, {
    invitationId: invId,
    recipientEmail: data.email,
    recipientName: data.name,
    role: data.role,
    section: cleanSection,
    sectionHead: cleanSectionHead,
    campusScope: data.campusScope || null,
    dailyTarget,
    expiresAt,
    signInUrl,
    invitedByEmail: auth.user.email,
  });

  return NextResponse.json({
    ok: true,
    invitationId: invId,
    expiresAt,
    signInUrl,
    emailSent: delivery.emailSent,
    emailStatus: delivery.emailStatus,
    emailError: delivery.emailError,
  });
}

export async function PATCH(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "people.manage");
  if ("response" in auth) return auth.response;
  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "People & Access is reserved for the Head of QA." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = UpdateInviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid invitation update." }, { status: 400 });
  }

  const origin = new URL(request.url).origin;

  if (parsed.data.action === "test_email") {
    const testDelivery = await sendTestMailerEmail(env, auth.user.email, auth.user.name, origin);
    return NextResponse.json({
      ok: true,
      emailSent: testDelivery.emailSent,
      emailStatus: testDelivery.emailStatus,
      emailError: testDelivery.emailError,
      recipientEmail: auth.user.email,
    });
  }

  const db = getDb(env.DB);
  const now = new Date();
  const nowIso = now.toISOString();

  if (parsed.data.action === "resend_pending") {
    const openInvites = await db
      .select()
      .from(invitations)
      .where(and(isNull(invitations.acceptedAt), isNull(invitations.cancelledAt)));

    if (openInvites.length === 0) {
      return NextResponse.json({
        ok: true,
        total: 0,
        sentCount: 0,
        deferredCount: 0,
        failedCount: 0,
        lastError: null,
      });
    }

    const thresholds = await getSettingValue(env.DB, "thresholds");
    const nextExpiry = new Date(
      now.getTime() + (thresholds.inviteExpiryDays || 7) * 24 * 60 * 60 * 1000
    ).toISOString();

    let sentCount = 0;
    let deferredCount = 0;
    let failedCount = 0;
    let lastError: string | null = null;

    for (const inv of openInvites) {
      await db
        .update(invitations)
        .set({ expiresAt: nextExpiry, cancelledAt: null })
        .where(eq(invitations.id, inv.id));

      const signInUrl = buildInviteSignInUrl(origin, inv.email);
      const delivery = await sendInvitationEmail(env, {
        invitationId: inv.id,
        recipientEmail: inv.email,
        recipientName: inv.name,
        role: inv.role,
        section: inv.section,
        sectionHead: inv.sectionHead,
        campusScope: inv.campusScope,
        dailyTarget: inv.dailyTarget,
        expiresAt: nextExpiry,
        signInUrl,
        invitedByEmail: auth.user.email,
      });

      if (delivery.emailSent) sentCount++;
      else if (delivery.emailStatus === "DeferredNoMailer") deferredCount++;
      else failedCount++;
      if (delivery.emailError) lastError = delivery.emailError;
    }

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "invites_bulk_resent",
      entityType: "invitation",
      entityId: "bulk",
      newValue: {
        total: openInvites.length,
        sentCount,
        deferredCount,
        failedCount,
        expiresAt: nextExpiry,
      },
    });

    return NextResponse.json({
      ok: true,
      total: openInvites.length,
      sentCount,
      deferredCount,
      failedCount,
      lastError,
      expiresAt: nextExpiry,
    });
  }

  const rows = await db
    .select()
    .from(invitations)
    .where(eq(invitations.id, parsed.data.id))
    .limit(1);
  const inv = rows[0];
  if (!inv) {
    return NextResponse.json({ error: "Invitation not found." }, { status: 404 });
  }
  if (inv.acceptedAt) {
    return NextResponse.json({ error: "This invitation was already accepted." }, { status: 409 });
  }

  if (parsed.data.action === "cancel") {
    await db
      .update(invitations)
      .set({ cancelledAt: nowIso })
      .where(eq(invitations.id, inv.id));

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "invite_cancelled",
      entityType: "invitation",
      entityId: inv.id,
      oldValue: { email: inv.email, expiresAt: inv.expiresAt },
      newValue: { cancelledAt: nowIso },
    });
    return NextResponse.json({ ok: true });
  }

  const thresholds = await getSettingValue(env.DB, "thresholds");
  const nextExpiry = new Date(
    now.getTime() + (thresholds.inviteExpiryDays || 7) * 24 * 60 * 60 * 1000
  ).toISOString();

  await db
    .update(invitations)
    .set({ expiresAt: nextExpiry, cancelledAt: null })
    .where(eq(invitations.id, inv.id));

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "invite_resent",
    entityType: "invitation",
    entityId: inv.id,
    oldValue: { email: inv.email, expiresAt: inv.expiresAt },
    newValue: { email: inv.email, expiresAt: nextExpiry },
  });

  const signInUrl = buildInviteSignInUrl(origin, inv.email);
  const delivery = await sendInvitationEmail(env, {
    invitationId: inv.id,
    recipientEmail: inv.email,
    recipientName: inv.name,
    role: inv.role,
    section: inv.section,
    sectionHead: inv.sectionHead,
    campusScope: inv.campusScope,
    dailyTarget: inv.dailyTarget,
    expiresAt: nextExpiry,
    signInUrl,
    invitedByEmail: auth.user.email,
  });

  return NextResponse.json({
    ok: true,
    expiresAt: nextExpiry,
    signInUrl,
    emailSent: delivery.emailSent,
    emailStatus: delivery.emailStatus,
    emailError: delivery.emailError,
  });
}
