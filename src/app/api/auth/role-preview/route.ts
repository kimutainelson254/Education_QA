import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import {
  getSessionUser,
  PREVIEW_ROLES,
  ROLE_PREVIEW_COOKIE,
  type PreviewRoleKey,
} from "@/lib/auth/session";

const RolePreviewSchema = z.object({
  mode: z.string().trim().min(1).max(120),
});

export async function GET() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if ((user.realRole || user.role) !== "HOD") {
    return NextResponse.json(
      { error: "Only the Head of QA can use Read-Only Account Preview." },
      { status: 403 }
    );
  }

  const db = getDb(env.DB);
  const activeUsers = await db
    .select({
      id: users.id,
      name: users.name,
      role: users.role,
      section: users.section,
      sectionHead: users.sectionHead,
    })
    .from(users)
    .where(eq(users.status, "Active"))
    .orderBy(asc(users.role), asc(users.name));

  return NextResponse.json({
    activePreviewKey: user.previewKey || "off",
    activePreviewLabel: user.previewLabel || null,
    users: activeUsers.filter((u) => u.role !== "HOD"),
  });
}

/**
 * Allows an authenticated HOD to switch into a strictly Read-Only preview
 * of another team member's account or role template (all writes locked).
 */
export async function POST(request: NextRequest) {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if ((user.realRole || user.role) !== "HOD") {
    return NextResponse.json(
      { error: "Only the Head of QA can use Read-Only Account Preview." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = RolePreviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose a valid preview target." }, { status: 400 });
  }

  const mode = parsed.data.mode;
  let label: string | null = null;
  let targetRole: string | null = null;

  if (mode === "off") {
    label = null;
  } else if (mode in PREVIEW_ROLES) {
    const cfg = PREVIEW_ROLES[mode as PreviewRoleKey];
    label = cfg.label;
    targetRole = cfg.role;
  } else if (mode.startsWith("user:")) {
    const targetId = mode.slice(5).trim();
    if (!targetId) {
      return NextResponse.json({ error: "Invalid user selection." }, { status: 400 });
    }
    const db = getDb(env.DB);
    const rows = await db
      .select({ id: users.id, name: users.name, role: users.role, sectionHead: users.sectionHead })
      .from(users)
      .where(and(eq(users.id, targetId), eq(users.status, "Active")))
      .limit(1);
    const target = rows[0];
    if (!target) {
      return NextResponse.json({ error: "Selected active user account was not found." }, { status: 404 });
    }
    label = `${target.name} (${target.role}${target.sectionHead ? " · Section Head" : ""})`;
    targetRole = target.role;
  } else {
    return NextResponse.json({ error: "Choose a valid preview account or role." }, { status: 400 });
  }

  const isProd = request.nextUrl.protocol === "https:";
  const res = NextResponse.json({
    ok: true,
    mode,
    label,
  });

  if (mode === "off") {
    res.cookies.delete(ROLE_PREVIEW_COOKIE);
  } else {
    res.cookies.set(ROLE_PREVIEW_COOKIE, mode, {
      httpOnly: true,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      maxAge: 8 * 3600,
    });
  }

  await recordAudit(env.DB, {
    actorUserId: user.id,
    actorEmail: user.email,
    action: mode === "off" ? "role_preview_ended" : "role_preview_started",
    entityType: "session",
    entityId: user.id,
    newValue: { previewMode: mode, targetRole },
  });

  return res;
}
