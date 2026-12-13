import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { verificationLogs, verificationRegistry } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { formatVerNo, isValidLuhn12 } from "@/lib/qa/rules";

const LookupSchema = z.object({
  rawInput: z.string().trim().min(1, "Enter a 12-digit verification number."),
});

const UpdateStatusSchema = z.object({
  verificationNo: z.string().trim().min(1),
  newStatus: z.enum(["Valid", "Voided", "Superseded"]),
  notes: z.string().trim().max(300).optional().default(""),
});

export async function GET() {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "verify");
  if ("response" in auth) return auth.response;

  const db = getDb(env.DB);
  const [recentLogs, registryRows] = await Promise.all([
    db
      .select()
      .from(verificationLogs)
      .orderBy(desc(verificationLogs.timestamp))
      .limit(40),
    db
      .select({ verificationNo: verificationRegistry.verificationNo, status: verificationRegistry.status })
      .from(verificationRegistry),
  ]);

  return NextResponse.json({
    registryCount: registryRows.length,
    recentLogs,
  });
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "verify");
  if ("response" in auth) return auth.response;

  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "Access denied. Only the Head of QA can verify documents." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = LookupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Enter a verification number." },
      { status: 400 }
    );
  }

  const db = getDb(env.DB);
  const now = new Date();
  const nowIso = now.toISOString();
  const tenMinsAgo = new Date(now.getTime() - 10 * 60 * 1000).toISOString();

  // Check Cloudflare Rate Limiter + D1 repeated failure lockout (10 min pause after 10 failures)
  if (env.VERIFY_LIMITER) {
    const { success } = await env.VERIFY_LIMITER.limit({ key: `verify:${auth.user.id}` });
    if (!success) {
      return NextResponse.json(
        {
          rateLimited: true,
          error: "Too many verification attempts. Lookups are paused briefly.",
        },
        { status: 429 }
      );
    }
  }

  const recentFails = await db
    .select({ id: verificationLogs.id })
    .from(verificationLogs)
    .where(
      and(
        eq(verificationLogs.checkerEmail, auth.user.email),
        eq(verificationLogs.result, "NOT_FOUND"),
        gte(verificationLogs.timestamp, tenMinsAgo)
      )
    );

  if (recentFails.length >= 10) {
    await db.insert(verificationLogs).values({
      id: crypto.randomUUID(),
      timestamp: nowIso,
      checkedBy: auth.user.name,
      checkerEmail: auth.user.email,
      inputEntered: parsed.data.rawInput,
      normalizedNo: "",
      result: "RATE_LIMITED",
      status: "Paused",
      details: "Paused for 10 minutes after repeated failed lookups",
      rowHash: `app:vlog:${nowIso}`,
      sourceSheet: "App",
      importedAt: nowIso,
    });
    return NextResponse.json(
      {
        rateLimited: true,
        error: "Too many failed lookups. Verification lookups are paused for 10 minutes.",
      },
      { status: 429 }
    );
  }

  const digits = parsed.data.rawInput.replace(/\D/g, "");
  if (!isValidLuhn12(digits)) {
    await db.insert(verificationLogs).values({
      id: crypto.randomUUID(),
      timestamp: nowIso,
      checkedBy: auth.user.name,
      checkerEmail: auth.user.email,
      inputEntered: parsed.data.rawInput,
      normalizedNo: digits,
      result: "INVALID_CHECK_DIGIT",
      status: "Typing Error",
      details: "Luhn-12 check digit failed",
      rowHash: `app:vlog:${nowIso}`,
      sourceSheet: "App",
      importedAt: nowIso,
    });
    return NextResponse.json({
      outcome: "INVALID_CHECK_DIGIT",
      error: "This verification number has a typing error (failed Luhn-12 check digit). Please re-check.",
    });
  }

  const formatted = formatVerNo(digits);
  const allRegistry = await db.select().from(verificationRegistry);
  const match = allRegistry.find(
    (r) => String(r.verificationNo || "").replace(/\D/g, "") === digits
  );

  if (!match) {
    await db.insert(verificationLogs).values({
      id: crypto.randomUUID(),
      timestamp: nowIso,
      checkedBy: auth.user.name,
      checkerEmail: auth.user.email,
      inputEntered: parsed.data.rawInput,
      normalizedNo: formatted,
      result: "NOT_FOUND",
      status: "Not Found",
      details: "No matching record in Verification_Registry",
      rowHash: `app:vlog:${nowIso}`,
      sourceSheet: "App",
      importedAt: nowIso,
    });
    return NextResponse.json({
      outcome: "NOT_FOUND",
      verificationNo: formatted,
    });
  }

  const outcome = (match.status || "").trim().toLowerCase() === "valid" ? "VALID" : "WARNING";
  await db.insert(verificationLogs).values({
    id: crypto.randomUUID(),
    timestamp: nowIso,
    checkedBy: auth.user.name,
    checkerEmail: auth.user.email,
    inputEntered: parsed.data.rawInput,
    normalizedNo: formatted,
    result: outcome,
    status: match.status || "Valid",
    details: `${match.teacher || "Teacher"} (${match.copyType || "Rubric"})`,
    rowHash: `app:vlog:${nowIso}`,
    sourceSheet: "App",
    importedAt: nowIso,
  });

  return NextResponse.json({
    outcome,
    verificationNo: formatted,
    record: match,
  });
}

export async function PATCH(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB, "verify");
  if ("response" in auth) return auth.response;

  if (auth.user.role !== "HOD") {
    return NextResponse.json(
      { error: "Access denied. Only the Head of QA can update verification status." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = UpdateStatusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid status update." }, { status: 400 });
  }

  const digits = parsed.data.verificationNo.replace(/\D/g, "");
  if (!isValidLuhn12(digits)) {
    return NextResponse.json({ error: "Invalid 12-digit verification number." }, { status: 400 });
  }

  const db = getDb(env.DB);
  const allRows = await db.select().from(verificationRegistry);
  const target = allRows.find(
    (r) => String(r.verificationNo || "").replace(/\D/g, "") === digits
  );
  if (!target) {
    return NextResponse.json({ error: "Verification record not found." }, { status: 404 });
  }

  await db
    .update(verificationRegistry)
    .set({
      status: parsed.data.newStatus,
      notes: parsed.data.notes || target.notes,
    })
    .where(eq(verificationRegistry.verificationNo, target.verificationNo));

  await recordAudit(env.DB, {
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "verification_status_updated",
    entityType: "verification_registry",
    entityId: target.verificationNo,
    oldValue: { status: target.status },
    newValue: { status: parsed.data.newStatus, notes: parsed.data.notes },
  });

  return NextResponse.json({
    ok: true,
    message: `Updated ${target.verificationNo} status to ${parsed.data.newStatus}.`,
  });
}
