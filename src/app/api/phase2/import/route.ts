import { NextRequest, NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { getEnv } from "@/lib/env";
import { getDb } from "@/db";
import { importRuns } from "@/db/schema";
import { getSessionUser } from "@/lib/auth/session";
import { runSheetImport } from "@/lib/sheets/importer";

export async function GET() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user || user.role !== "HOD") {
    return NextResponse.json(
      { error: "Access denied. Only the Head of QA may view import status." },
      { status: user ? 403 : 401 }
    );
  }
  const db = getDb(env.DB);
  const runs = await db
    .select()
    .from(importRuns)
    .orderBy(desc(importRuns.startedAt))
    .limit(5);
  return NextResponse.json({ runs });
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user || user.role !== "HOD") {
    return NextResponse.json(
      { error: "Access denied. Only the Head of QA may run the Sheet importer." },
      { status: user ? 403 : 401 }
    );
  }
  const body = (await request.json().catch(() => ({}))) as { dryRun?: boolean };
  const dryRun = body.dryRun !== false;

  try {
    const result = await runSheetImport(env, {
      dryRun,
      triggeredBy: user.role,
      mode: dryRun ? "dry_run" : "live",
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sheet import failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
