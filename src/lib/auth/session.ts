import { cookies } from "next/headers";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { sessions, users } from "@/db/schema";

export const SESSION_COOKIE_NAME = "quaso_session";
export const ROLE_PREVIEW_COOKIE = "quaso_role_preview";
const SESSION_DAYS = 30;
const IDLE_TIMEOUT_DAYS = 7;

export const PREVIEW_ROLES = {
  quaso: { label: "QUASO Officer", role: "QUASO", sectionHead: false },
  quaso_head: { label: "QUASO · Section Head", role: "QUASO", sectionHead: true },
  data_analyst: { label: "Data Analyst", role: "Data Analyst", sectionHead: false },
  education_manager: { label: "Education Manager", role: "Education Manager", sectionHead: false },
  headteacher: {
    label: "Headteacher (Campus view · Main KG)",
    name: "Main KG Headteacher",
    role: "Principal / Headteacher",
    sectionHead: false,
    section: "Headteacher",
    campusScope: "Main KG",
    dailyTarget: 1,
  },
  principal: {
    label: "Principal (Campus view · 200 Street)",
    name: "200 Street Principal",
    role: "Principal / Headteacher",
    sectionHead: false,
    section: "Principal",
    campusScope: "200 Street",
    dailyTarget: 1,
  },
  principal_headteacher: {
    label: "Principal / Headteacher (Campus view · Main KG)",
    name: "Main KG Headteacher",
    role: "Principal / Headteacher",
    sectionHead: false,
    section: "Headteacher",
    campusScope: "Main KG",
    dailyTarget: 1,
  },
} as const;
export type PreviewRoleKey = keyof typeof PREVIEW_ROLES;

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
  realRole?: string;
  previewKey?: string | null;
  previewLabel?: string | null;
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

  const previewRaw = row.role === "HOD" ? (cookieStore.get(ROLE_PREVIEW_COOKIE)?.value || "").trim() : "";

  if (previewRaw.startsWith("user:")) {
    const targetId = previewRaw.slice(5).trim();
    if (targetId) {
      const targetRows = await db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          role: users.role,
          section: users.section,
          sectionHead: users.sectionHead,
          campusScope: users.campusScope,
          dailyTarget: users.dailyTarget,
          status: users.status,
        })
        .from(users)
        .where(and(eq(users.id, targetId), eq(users.status, "Active")))
        .limit(1);
      const target = targetRows[0];
      if (target) {
        const suffix = target.sectionHead ? " · Section Head" : "";
        return {
          id: row.userId,
          email: target.email,
          name: target.name,
          role: target.role,
          realRole: row.role,
          previewKey: previewRaw,
          previewLabel: `${target.name} (${target.role}${suffix})`,
          section: target.section,
          sectionHead: target.sectionHead,
          campusScope: target.campusScope,
          dailyTarget: target.dailyTarget,
          status: row.status,
          lastLoginAt: row.lastLoginAt,
        };
      }
    }
  }

  const previewConfig =
    previewRaw && previewRaw in PREVIEW_ROLES
      ? PREVIEW_ROLES[previewRaw as PreviewRoleKey]
      : null;

  return {
    id: row.userId,
    email: row.email,
    name: previewConfig && "name" in previewConfig ? previewConfig.name : row.name,
    role: previewConfig ? previewConfig.role : row.role,
    realRole: row.role,
    previewKey: previewConfig ? previewRaw : null,
    previewLabel: previewConfig ? previewConfig.label : null,
    section:
      previewConfig && "section" in previewConfig ? previewConfig.section : row.section,
    sectionHead: previewConfig ? previewConfig.sectionHead : row.sectionHead,
    campusScope:
      previewConfig && "campusScope" in previewConfig
        ? previewConfig.campusScope
        : row.campusScope,
    dailyTarget:
      previewConfig && "dailyTarget" in previewConfig
        ? previewConfig.dailyTarget
        : row.dailyTarget,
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
