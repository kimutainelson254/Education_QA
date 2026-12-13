import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import {
  getSessionUser,
  PREVIEW_ROLES,
  ROLE_PREVIEW_COOKIE,
  type PreviewRoleKey,
} from "@/lib/auth/session";

const RolePreviewSchema = z.object({
  mode: z.enum(["off", "quaso", "quaso_head", "data_analyst", "education_manager"]),
});

/**
 * Allows an authenticated HOD to switch into a strictly Read-Only role preview
 * (never impersonating another named person's identity, and never allowing writes).
 */
export async function POST(request: NextRequest) {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if ((user.realRole || user.role) !== "HOD") {
    return NextResponse.json(
      { error: "Only the Head of QA can use Read-Only Role Preview." },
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
    return NextResponse.json({ error: "Choose a valid preview role." }, { status: 400 });
  }

  const mode = parsed.data.mode;
  const isProd = request.nextUrl.protocol === "https:";
  const res = NextResponse.json({
    ok: true,
    mode,
    label: mode === "off" ? null : PREVIEW_ROLES[mode as PreviewRoleKey].label,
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
    newValue: { previewMode: mode },
  });

  return res;
}
