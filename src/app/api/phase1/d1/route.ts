import { NextRequest, NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { getEnv } from "@/lib/env";
import { getDb } from "@/db";
import { phase1ProbeRows } from "@/db/schema";
import { getSessionUser } from "@/lib/auth/session";

export async function GET() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const db = getDb(env.DB);
  const rows = await db
    .select()
    .from(phase1ProbeRows)
    .orderBy(desc(phase1ProbeRows.createdAt))
    .limit(10);
  return NextResponse.json({ rows });
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as { note?: string };
  const note = String(body.note || "DEMO TEST staging D1 write").slice(0, 140);
  const row = {
    id: crypto.randomUUID(),
    note: note.startsWith("DEMO TEST") ? note : `DEMO TEST ${note}`,
    createdByEmail: user.email,
    createdAt: new Date().toISOString(),
  };
  const db = getDb(env.DB);
  await db.insert(phase1ProbeRows).values(row);
  return NextResponse.json({ row });
}
