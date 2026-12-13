import { cookies } from "next/headers";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { sessions, users } from "@/db/schema";

export const SESSION_COOKIE_NAME = "quaso_session";
const SESSION_DAYS = 30;
const IDLE_TIMEOUT_DAYS = 7;

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function generateSessionSecretToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
  section: string | null;
  sectionHead: boolean;
  campusScope: string | null;
  dailyTarget: number;
  status: string;
  lastLoginAt: string | null;
}

export async function createUserSession(
  d1: D1Database,
  userId: string,
  meta?: { userAgent?: string; ipHint?: string }
): Promise<{ token: string; expiresAt: Date }> {
  const db = getDb(d1);
  const rawToken = generateSessionSecretToken();
  const tokenHash = await sha256Hex(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await db.insert(sessions).values({
    id: tokenHash,
    userId,
    userAgent: meta?.userAgent ? meta.userAgent.slice(0, 140) : null,
    ipHint: meta?.ipHint ? meta.ipHint.slice(0, 40) : null,
    createdAt: now.toISOString(),
    lastSeenAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
    revokedAt: null,
  });

  return { token: rawToken, expiresAt };
}

export async function getSessionUser(d1: D1Database): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const tokenHash = await sha256Hex(rawToken);
  const nowIso = new Date().toISOString();
  const db = getDb(d1);

  const rows = await db
    .select({
      sessionId: sessions.id,
      lastSeenAt: sessions.lastSeenAt,
      userId: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      section: users.section,
      sectionHead: users.sectionHead,
      campusScope: users.campusScope,
      dailyTarget: users.dailyTarget,
      status: users.status,
      lastLoginAt: users.lastLoginAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(
        eq(sessions.id, tokenHash),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, nowIso)
      )
    )
    .limit(1);

  const row = rows[0];
  if (!row || row.status !== "Active") return null;

  // Enforce 7-day idle session timeout alongside 30-day absolute expiry
  const lastSeenMs = Date.parse(row.lastSeenAt || "");
  if (Number.isFinite(lastSeenMs) && Date.now() - lastSeenMs > IDLE_TIMEOUT_DAYS * 86_400_000) {
    await db
      .update(sessions)
      .set({ revokedAt: nowIso })
      .where(eq(sessions.id, row.sessionId));
    return null;
  }

  // Refresh session lastSeenAt at most every 5 minutes to avoid extra writes on burst reads
  if (!Number.isFinite(lastSeenMs) || Date.now() - lastSeenMs > 5 * 60 * 1000) {
    await db
      .update(sessions)
      .set({ lastSeenAt: nowIso })
      .where(eq(sessions.id, row.sessionId));
  }

  return {
    id: row.userId,
    email: row.email,
    name: row.name,
    role: row.role,
    section: row.section,
    sectionHead: row.sectionHead,
    campusScope: row.campusScope,
    dailyTarget: row.dailyTarget,
    status: row.status,
    lastLoginAt: row.lastLoginAt,
  };
}

export async function revokeAllSessionsForUser(d1: D1Database, userId: string): Promise<number> {
  const db = getDb(d1);
  const active = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(eq(sessions.userId, userId));
  if (active.length === 0) return 0;
  await db.delete(sessions).where(eq(sessions.userId, userId));
  return active.length;
}

export async function revokeCurrentSession(d1: D1Database): Promise<void> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return;
  const tokenHash = await sha256Hex(rawToken);
  const db = getDb(d1);
  await db.delete(sessions).where(eq(sessions.id, tokenHash));
}

export function sessionCookieOptions(requestUrl: string, expires: Date) {
  const isHttps = new URL(requestUrl).protocol === "https:";
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: "lax" as const,
    path: "/",
    expires,
  };
}
