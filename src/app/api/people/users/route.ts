import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { invitations, notificationPreferences, pushSubscriptions, users } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { checkLastHodSafeguard, requireAuthorizedUser } from "@/lib/auth/permissions";
import { revokeAllSessionsForUser } from "@/lib/auth/session";
import { ALL_VALID_USER_ROLES } from "@/lib/settings/defaults";

const UpdateUserSchema = z.object({
  id: z.string().trim().min(1),
  action: z.enum(["update", "suspend", "reactivate", "revoke", "delete"]),
  name: z.string().trim().min(2).max(120).optional(),
  role: z.enum(ALL_VALID_USER_ROLES).optional(),
  section: z.string().trim().max(80).nullable().optional(),
  sectionHead: z.boolean().optional(),
  campusScope: z.string().trim().max(120).nullable().optional(),
  dailyTarget: z.coerce.number().int().min(0).max(20).optional(),
});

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

  const parsed = UpdateUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid account update." },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const db = getDb(env.DB);
  const rows = await db.select().from(users).where(eq(users.id, input.id)).limit(1);
  const target = rows[0];
  if (!target) {
    return NextResponse.json({ error: "User account not found." }, { status: 404 });
  }

  const bootstrapEmail = (env.ADMIN_BOOTSTRAP_EMAIL || "").trim().toLowerCase();
  const isProtectedOwner = Boolean(
    bootstrapEmail && target.email.trim().toLowerCase() === bootstrapEmail
  );
  const isSelf = target.id === auth.user.id;

  const nextRole = input.role ?? target.role;
  let nextStatus = target.status;
  if (input.action === "suspend") nextStatus = "Suspended";
  else if (input.action === "revoke" || input.action === "delete") nextStatus = "Revoked";
  else if (input.action === "reactivate") nextStatus = "Active";

  if (isProtectedOwner && (input.action === "suspend" || input.action === "revoke" || input.action === "delete" || nextRole !== "HOD")) {
    return NextResponse.json(
      {
        error:
          "The creator/owner account is permanently protected and cannot be suspended, revoked, deleted, or demoted from HOD.",
      },
      { status: 409 }
    );
  }

  if (isSelf && (input.action === "suspend" || input.action === "revoke" || input.action === "delete")) {
    return NextResponse.json(
      { error: "You cannot suspend, revoke, or delete the account you are currently signed in with." },
      { status: 409 }
    );
  }

  const safeguard = await checkLastHodSafeguard(env.DB, target, nextRole, nextStatus);
  if (!safeguard.allowed) {
    return NextResponse.json({ error: safeguard.reason }, { status: 409 });
  }

  const nowIso = new Date().toISOString();
  const oldSnapshot = {
    name: target.name,
    role: target.role,
    section: target.section,
    sectionHead: target.sectionHead,
    campusScope: target.campusScope,
    dailyTarget: target.dailyTarget,
    status: target.status,
    revokedAt: target.revokedAt,
  };

  if (input.action === "delete") {
    const emailLower = target.email.trim().toLowerCase();
    const droppedSessions = await revokeAllSessionsForUser(env.DB, target.id);
    await db
      .update(invitations)
      .set({ cancelledAt: nowIso })
      .where(
        and(
          eq(invitations.email, emailLower),
          isNull(invitations.acceptedAt),
          isNull(invitations.cancelledAt)
        )
      );
    await db.delete(pushSubscriptions).where(eq(pushSubscriptions.userEmail, emailLower));
    await db.delete(notificationPreferences).where(eq(notificationPreferences.userEmail, emailLower));
    await db.delete(users).where(eq(users.id, target.id));

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "user_deleted",
      entityType: "user",
      entityId: target.id,
      oldValue: oldSnapshot,
      newValue: { deletedAt: nowIso, droppedSessions, preservedHistoricalRecords: true },
    });

    return NextResponse.json({ ok: true, deleted: true, droppedSessions });
  }

  if (input.action === "suspend" || input.action === "revoke") {
    const revokedAt = input.action === "revoke" ? nowIso : target.revokedAt;
    await db
      .update(users)
      .set({ status: nextStatus, revokedAt })
      .where(eq(users.id, target.id));

    const droppedSessions = await revokeAllSessionsForUser(env.DB, target.id);
    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: input.action === "revoke" ? "user_revoked" : "user_suspended",
      entityType: "user",
      entityId: target.id,
      oldValue: oldSnapshot,
      newValue: { ...oldSnapshot, status: nextStatus, revokedAt, droppedSessions },
    });

    return NextResponse.json({ ok: true, droppedSessions });
  }

  if (input.action === "reactivate") {
    await db
      .update(users)
      .set({ status: "Active", revokedAt: null })
      .where(eq(users.id, target.id));

    await recordAudit(env.DB, {
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "user_reactivated",
      entityType: "user",
      entityId: target.id,
      oldValue: oldSnapshot,
      newValue: { ...oldSnapshot, status: "Active", revokedAt: null },
    });

    return NextResponse.json({ ok: true });
  }

  const sectionApplies = nextRole === "QUASO" || nextRole === "Principal / Headteacher";
  const updated = {
    name: input.name ?? target.name,
    role: nextRole,
    section: sectionApplies
      ? input.section !== undefined
        ? input.section || null
        : target.section
      : null,
    sectionHead: nextRole === "QUASO" ? input.sectionHead ?? target.sectionHead : false,
    campusScope:
      input.campusScope !== undefined ? input.campusScope || null : target.campusScope,
    dailyTarget: input.dailyTarget ?? target.dailyTarget,
  };

  await db.update(users).set(updated).where(eq(users.id, target.id));

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "user_updated",
    entityType: "user",
    entityId: target.id,
    oldValue: oldSnapshot,
    newValue: { ...updated, status: target.status },
  });

  return NextResponse.json({ ok: true });
}
