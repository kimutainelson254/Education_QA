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
import { loadIqaReportSource } from "@/lib/elm_report_api/source";
import { buildIqaMonthlyReport } from "@/lib/elm_report_api/builder";
import { todayNairobiIso } from "@/lib/qa/rules";

const PlanRowSchema = z.object({
  activity: z.string().trim().min(1),
  where: z.string().trim().optional().default(""),
  date: z.string().trim().optional().default(""),
  owner: z.string().trim().optional().default(""),
});

const SaveEmSchema = z.union([
  z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/, "Choose a valid month (YYYY-MM)."),
    payloadJson: z.string().trim().min(2),
  }),
  z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/, "Choose a valid month (YYYY-MM)."),
    iqaPlan: z.array(PlanRowSchema),
  }),
]);

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const allowed = auth.user.role === "HOD";
  if (!allowed) {
    return NextResponse.json(
      { error: "Access restricted to the Head of QA." },
      { status: 403 }
    );
  }

  const reqMonth = request.nextUrl.searchParams.get("month") || todayNairobiIso().slice(0, 7);
  const [summary, stored, iqaSource] = await Promise.all([
    computeEducationManagerSummary(env.DB, reqMonth),
    getStoredEmPayload(env.DB, reqMonth),
    loadIqaReportSource(env.DB, reqMonth),
  ]);
  const iqaReport = buildIqaMonthlyReport(iqaSource);

  return NextResponse.json({
    month: reqMonth,
    summary,
    storedSource: stored.source,
    storedUpdatedAt: stored.row?.updatedAt || null,
    storedUpdatedBy: stored.row?.updatedBy || null,
    storedPayload: stored.data,
    iqaChallenges: iqaReport.data.challenges,
    iqaPlan: iqaReport.data.plan,
    iqaReport,
  });
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "Only the Head of QA can save EM report payloads." },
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

  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();
  const existing = await db
    .select()
    .from(emAutofillPayloads)
    .where(eq(emAutofillPayloads.month, parsed.data.month))
    .limit(1);

  let nextPayloadJson = "";
  if ("iqaPlan" in parsed.data) {
    let baseObj: Record<string, unknown> = {};
    if (existing[0]?.payloadJson) {
      try {
        const raw = JSON.parse(existing[0].payloadJson) as unknown;
        if (raw && typeof raw === "object" && !Array.isArray(raw)) {
          baseObj = raw as Record<string, unknown>;
        }
      } catch {
        baseObj = {};
      }
    } else {
      baseObj = (await computeEducationManagerSummary(
        env.DB,
        parsed.data.month
      )) as unknown as Record<string, unknown>;
    }
    baseObj.iqaPlan = parsed.data.iqaPlan;
    nextPayloadJson = JSON.stringify(baseObj);
  } else {
    try {
      JSON.parse(parsed.data.payloadJson);
    } catch {
      return NextResponse.json({ error: "Payload JSON is malformed." }, { status: 400 });
    }
    nextPayloadJson = parsed.data.payloadJson;
  }

  const id = existing[0]?.id || crypto.randomUUID();
  const values = {
    month: parsed.data.month,
    updatedAt: nowIso,
    updatedBy: auth.user.name,
    payloadJson: nextPayloadJson,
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
    action: "iqaPlan" in parsed.data ? "em_iqa_plan_saved" : "em_payload_saved",
    entityType: "em_autofill_payload",
    entityId: parsed.data.month,
    newValue: { updatedBy: auth.user.name },
  });

  return NextResponse.json({
    ok: true,
    message:
      "iqaPlan" in parsed.data
        ? `Saved ${parsed.data.iqaPlan.length} next-month IQA plan item(s) for ${parsed.data.month}.`
        : `Saved Education Manager payload for ${parsed.data.month}.`,
  });
}
