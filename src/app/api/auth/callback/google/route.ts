import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getEnv } from "@/lib/env";
import { getDb } from "@/db";
import { invitations, users } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { exchangeAndVerifyGoogleCode } from "@/lib/auth/google";
import {
  createUserSession,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
} from "@/lib/auth/session";

function errorRedirect(origin: string, code: string, email?: string, dateStr?: string) {
  const url = new URL("/", origin);
  url.searchParams.set("authError", code);
  if (email) url.searchParams.set("email", email);
  if (dateStr) url.searchParams.set("date", dateStr);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const origin = new URL(request.url).origin;
  const search = request.nextUrl.searchParams;
  const code = search.get("code");
  const state = search.get("state");
  const oauthErr = search.get("error");

  if (oauthErr || !code || !state) {
    console.warn("auth_callback_fail:google_cancelled", oauthErr || "missing_params");
    return errorRedirect(origin, "google_cancelled");
  }

  const expectedState = request.cookies.get("quaso_oauth_state")?.value;
  const codeVerifier = request.cookies.get("quaso_oauth_verifier")?.value;
  if (!expectedState || !codeVerifier || state !== expectedState) {
    console.warn("auth_callback_fail:state_mismatch");
    return errorRedirect(origin, "state_mismatch");
  }

  const env = await getEnv();
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return errorRedirect(origin, "missing_google_config");
  }

  let verified: { email: string; emailVerified: boolean; name: string };
  try {
    verified = await exchangeAndVerifyGoogleCode({
      code,
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      redirectUri: `${origin}/api/auth/callback/google`,
      codeVerifier,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "token_exchange_failed";
    console.warn("auth_callback_fail", msg);
    if (msg === "client_secret_swapped") return errorRedirect(origin, "client_secret_swapped");
    if (msg === "id_token_verify_failed") return errorRedirect(origin, "id_token_verify_failed");
    if (msg.startsWith("token_exchange:")) return errorRedirect(origin, "token_exchange_failed", undefined, msg.slice(15));
    return errorRedirect(origin, "token_exchange_failed");
  }

  if (!verified.emailVerified) {
    await recordAudit(env.DB, {
      actorEmail: verified.email,
      action: "sign_in_blocked",
      entityType: "auth",
      entityId: verified.email,
      newValue: { reason: "email_unverified" },
    });
    return errorRedirect(origin, "email_unverified", verified.email);
  }

  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();

  let userRows = await db
    .select()
    .from(users)
    .where(eq(users.email, verified.email))
    .limit(1);

  let account = userRows[0];

  // Check active invitation if account does not exist yet
  if (!account) {
    const invRows = await db
      .select()
      .from(invitations)
      .where(
        and(
          eq(invitations.email, verified.email),
          isNull(invitations.acceptedAt),
          isNull(invitations.cancelledAt)
        )
      )
      .orderBy(desc(invitations.createdAt))
      .limit(1);

    const inv = invRows[0];
    if (inv && inv.expiresAt > nowIso) {
      const newUserId = crypto.randomUUID();
      await db.insert(users).values({
        id: newUserId,
        email: verified.email,
        name: inv.name || verified.name,
        role: inv.role,
        section: inv.section,
        sectionHead: inv.sectionHead,
        campusScope: inv.campusScope,
        dailyTarget: inv.dailyTarget || (inv.role === "QUASO" || inv.role === "HOD" ? 3 : 1),
        status: "Active",
        revokedAt: null,
        lastLoginAt: nowIso,
        createdAt: nowIso,
      });
      await db
        .update(invitations)
        .set({ acceptedAt: nowIso })
        .where(eq(invitations.id, inv.id));

      await recordAudit(env.DB, {
        actorUserId: newUserId,
        actorEmail: verified.email,
        action: "invite_accepted",
        entityType: "invitation",
        entityId: inv.id,
        newValue: { userId: newUserId, role: inv.role, section: inv.section },
      });

      userRows = await db.select().from(users).where(eq(users.id, newUserId)).limit(1);
      account = userRows[0];
    } else if (inv && inv.expiresAt <= nowIso) {
      await recordAudit(env.DB, {
        actorEmail: verified.email,
        action: "sign_in_blocked",
        entityType: "auth",
        entityId: verified.email,
        newValue: { reason: "invite_expired", invitationId: inv.id },
      });
      return errorRedirect(origin, "invite_expired", verified.email);
    } else if (
      env.ADMIN_BOOTSTRAP_EMAIL &&
      verified.email === env.ADMIN_BOOTSTRAP_EMAIL.trim().toLowerCase()
    ) {
      // Allow initial HOD owner bootstrap on an empty users table without committing emails to Git
      const existingAny = await db.select({ id: users.id }).from(users).limit(1);
      if (existingAny.length === 0) {
        const newUserId = crypto.randomUUID();
        await db.insert(users).values({
          id: newUserId,
          email: verified.email,
          name: verified.name,
          role: "HOD",
          section: "Department",
          sectionHead: false,
          campusScope: "All",
          dailyTarget: 3,
          status: "Active",
          revokedAt: null,
          lastLoginAt: nowIso,
          createdAt: nowIso,
        });
        await recordAudit(env.DB, {
          actorUserId: newUserId,
          actorEmail: verified.email,
          action: "bootstrap_admin_created",
          entityType: "user",
          entityId: newUserId,
          newValue: { role: "HOD" },
        });
        userRows = await db.select().from(users).where(eq(users.id, newUserId)).limit(1);
        account = userRows[0];
      }
    }
  }

  if (!account) {
    await recordAudit(env.DB, {
      actorEmail: verified.email,
      action: "sign_in_blocked",
      entityType: "auth",
      entityId: verified.email,
      newValue: { reason: "not_invited" },
    });
    return errorRedirect(origin, "not_invited", verified.email);
  }

  if (account.status === "Revoked") {
    const revDate = account.revokedAt ? account.revokedAt.slice(0, 10) : "";
    await recordAudit(env.DB, {
      actorUserId: account.id,
      actorEmail: account.email,
      action: "sign_in_blocked",
      entityType: "auth",
      entityId: account.id,
      newValue: { reason: "access_revoked", revokedAt: account.revokedAt },
    });
    return errorRedirect(origin, "access_revoked", verified.email, revDate);
  }

  if (account.status === "Suspended") {
    await recordAudit(env.DB, {
      actorUserId: account.id,
      actorEmail: account.email,
      action: "sign_in_blocked",
      entityType: "auth",
      entityId: account.id,
      newValue: { reason: "access_suspended" },
    });
    return errorRedirect(origin, "access_suspended", verified.email);
  }

  await db
    .update(users)
    .set({ lastLoginAt: nowIso })
    .where(eq(users.id, account.id));

  const userAgent = request.headers.get("user-agent") || "Browser";
  const country = request.headers.get("cf-ipcountry") || "";
  const session = await createUserSession(env.DB, account.id, {
    userAgent,
    ipHint: country ? `Region ${country}` : "Web session",
  });

  await recordAudit(env.DB, {
    actorUserId: account.id,
    actorEmail: account.email,
    action: "sign_in",
    entityType: "session",
    entityId: account.id,
    newValue: { role: account.role, ipHint: country || "Web" },
  });
  const res = NextResponse.redirect(new URL("/", origin));
  res.cookies.delete("quaso_oauth_state");
  res.cookies.delete("quaso_oauth_verifier");
  res.cookies.set(
    SESSION_COOKIE_NAME,
    session.token,
    sessionCookieOptions(request.url, session.expiresAt)
  );
  return res;
}
