import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { requireAuthorizedUser } from "@/lib/auth/permissions";

const SubscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(8),
    auth: z.string().min(8),
  }),
});

export async function GET() {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const db = getDb(env.DB);
  const subs = await db
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userEmail, auth.user.email.toLowerCase()));

  return NextResponse.json({
    publicKey: env.VAPID_PUBLIC_KEY || null,
    configured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
    subscribedCount: subs.length,
  });
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = SubscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid push subscription payload." }, { status: 400 });
  }

  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();
  const email = auth.user.email.toLowerCase();

  await db
    .insert(pushSubscriptions)
    .values({
      id: crypto.randomUUID(),
      userEmail: email,
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
      userAgent: (request.headers.get("user-agent") || "").slice(0, 140),
      createdAt: nowIso,
    })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        userEmail: email,
        p256dh: parsed.data.keys.p256dh,
        auth: parsed.data.keys.auth,
      },
    });

  return NextResponse.json({ ok: true, message: "Web Push enabled for this device." });
}

export async function DELETE(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const endpoint = request.nextUrl.searchParams.get("endpoint") || "";
  if (!endpoint) return NextResponse.json({ error: "Missing endpoint." }, { status: 400 });

  const db = getDb(env.DB);
  await db
    .delete(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.endpoint, endpoint),
        eq(pushSubscriptions.userEmail, auth.user.email.toLowerCase())
      )
    );

  return NextResponse.json({ ok: true });
}
