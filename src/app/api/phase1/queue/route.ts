import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { getEnv } from "@/lib/env";
import { getDb } from "@/db";
import { queueProbeLogs } from "@/db/schema";
import { getSessionUser } from "@/lib/auth/session";

export async function GET() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const db = getDb(env.DB);
  const logs = await db
    .select()
    .from(queueProbeLogs)
    .orderBy(desc(queueProbeLogs.processedAt))
    .limit(10);
  return NextResponse.json({ logs });
}

export async function POST() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const probeId = crypto.randomUUID();
  await env.JOBS.send({
    type: "phase1_probe",
    probeId,
    triggeredBy: user.role,
    createdAt: new Date().toISOString(),
  });
  return NextResponse.json({ ok: true, probeId });
}
