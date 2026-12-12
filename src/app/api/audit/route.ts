import { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { listAuditLogs } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "audit.view");
  if ("response" in auth) return auth.response;

  const sp = request.nextUrl.searchParams;
  const action = sp.get("action") || undefined;
  const entityType = sp.get("entityType") || undefined;
  const limit = Number(sp.get("limit") || 120);

  const entries = await listAuditLogs(env.DB, { action, entityType, limit });
  return NextResponse.json({ entries });
}
