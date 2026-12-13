import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { emAutofillPayloads } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import {
  computeEducationManagerSummary,
  getStoredEmPayload,
} from "@/lib/qa/em-compute";
import { todayNairobiIso } from "@/lib/qa/rules";

const SaveEmSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, "Choose a valid month (YYYY-MM)."),
  payloadJson: z.string().trim().min(2),
});

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const allowed =
    auth.user.role === "HOD" ||
    auth.user.role === "Education Manager" ||
    auth.perms.has("compile");
  if (!allowed) {
    return NextResponse.json(
      { error: "Access restricted to Head of QA and Education Manager." },
      { status: 403 }
    );
  }

  const reqMonth = request.nextUrl.searchParams.get("month") || todayNairobiIso().slice(0, 7);
  const [summary, stored] = await Promise.all([
    computeEducationManagerSummary(env.DB, reqMonth),
    getStoredEmPayload(env.DB, reqMonth),
  ]);

  return NextResponse.json({
    month: reqMonth,
    summary,
    storedSource: stored.source,
    storedUpdatedAt: stored.row?.updatedAt || null,
    storedUpdatedBy: stored.row?.updatedBy || null,
    storedPayload: stored.data,
  });
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  if (auth.user.role !== "HOD" && auth.user.role !== "Education Manager") {
    return NextResponse.json(
      { error: "Only the Head of QA or Education Manager can save EM payloads." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = SaveEmSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid EM payload." },
      { status: 400 }
    );
  }

  try {
    JSON.parse(parsed.data.payloadJson);
  } catch {
    return NextResponse.json({ error: "Payload JSON is malformed." }, { status: 400 });
  }

  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();
  const existing = await db
    .select({ id: emAutofillPayloads.id })
    .from(emAutofillPayloads)
    .where(eq(emAutofillPayloads.month, parsed.data.month))
    .limit(1);

  const id = existing[0]?.id || crypto.randomUUID();
  const values = {
    month: parsed.data.month,
    updatedAt: nowIso,
    updatedBy: auth.user.name,
    payloadJson: parsed.data.payloadJson,
    rowHash: `app:em:${id}:${nowIso}`,
    sourceSheet: "App",
    importedAt: nowIso,
  };

  if (existing[0]) {
    await db
      .update(emAutofillPayloads)
      .set(values)
      .where(eq(emAutofillPayloads.id, id));
  } else {
    await db.insert(emAutofillPayloads).values({ id, ...values });
  }

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "em_payload_saved",
    entityType: "em_autofill_payload",
    entityId: parsed.data.month,
    newValue: { updatedBy: auth.user.name },
  });

  return NextResponse.json({
    ok: true,
    message: `Saved Education Manager payload for ${parsed.data.month}.`,
  });
}
