import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { verificationRegistry } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { formatVerNo } from "@/lib/qa/rules";
import { generateVerificationDigits12 } from "@/lib/qa/app-b-rubrics";

const VerificationRequestSchema = z.object({
  copyType: z.enum(["QA", "Teacher"]),
  date: z.string().trim().min(1).max(20),
  campus: z.string().trim().min(1).max(120),
  section: z.string().trim().min(1).max(80),
  teacher: z.string().trim().min(1).max(120),
  subject: z.string().trim().max(120).optional().default(""),
  className: z.string().trim().max(120).optional().default(""),
  lessonTitle: z.string().trim().max(240).optional().default(""),
  observer: z.string().trim().min(1).max(120),
  observerTitle: z.string().trim().max(80).optional().default(""),
  earned: z.union([z.number(), z.string()]).optional().nullable(),
  possible: z.union([z.number(), z.string()]).optional().nullable(),
  percentage: z.union([z.number(), z.string()]).optional().nullable(),
});

function normVal(v: string | null | undefined): string {
  return String(v || "")
    .replace(/^'/, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function normObsDateIso(raw: string | null | undefined): string {
  const s = String(raw || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!dmy) return normVal(s);
  return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
}

export async function POST(request: NextRequest) {
  const env = await getEnv();
  const auth = await requireAuthorizedUser(env.DB);
  if ("response" in auth) return auth.response;

  const canLessonForm = auth.user.role === "HOD" || auth.perms.has("lesson.observation");
  if (!canLessonForm) {
    return NextResponse.json(
      { success: false, error: "Permission denied." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = VerificationRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || "Missing required observation fields." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const obsDate = normObsDateIso(d.date);
  const targetKey = [
    d.copyType.toLowerCase(),
    obsDate,
    normVal(d.campus),
    normVal(d.section),
    normVal(d.teacher),
    normVal(d.observer),
    normVal(d.subject),
    normVal(d.lessonTitle),
    normVal(d.className),
  ].join("|");

  const db = getDb(env.DB);
  const allRows = await db.select().from(verificationRegistry);
  const existingDigits = new Set<string>();
  let matched: (typeof allRows)[number] | null = null;

  for (const r of allRows) {
    const digits = String(r.verificationNo || "").replace(/\D/g, "");
    if (digits) existingDigits.add(digits);
    if (!matched) {
      const rowKey = [
        normVal(r.copyType),
        normObsDateIso(r.observationDate),
        normVal(r.campus),
        normVal(r.section),
        normVal(r.teacher),
        normVal(r.observerName),
        normVal(r.subject),
        normVal(r.lessonTitle),
        normVal(r.className),
      ].join("|");
      if (rowKey === targetKey) matched = r;
    }
  }

  const nowStamp = new Date().toISOString().replace("T", " ").slice(0, 19);

  if (matched) {
    const nextCount = Number(matched.downloadCount || 0) + 1;
    await db
      .update(verificationRegistry)
      .set({
        downloadCount: nextCount,
        lastDownloaded: nowStamp,
      })
      .where(eq(verificationRegistry.verificationNo, matched.verificationNo));

    return NextResponse.json({
      success: true,
      verificationNo: matched.verificationNo,
      copyType: d.copyType,
      status: matched.status || "Valid",
      downloadCount: nextCount,
      reused: true,
    });
  }

  const digits12 = generateVerificationDigits12(existingDigits);
  const formattedNo = formatVerNo(digits12);
  const isQA = d.copyType === "QA";
  const earnedNum = Number(d.earned);
  const possibleNum = Number(d.possible);
  const aggScore =
    isQA && Number.isFinite(earnedNum) && Number.isFinite(possibleNum)
      ? `${earnedNum}/${possibleNum}`
      : "";
  const pctStr =
    isQA && d.percentage !== "" && d.percentage !== undefined && d.percentage !== null
      ? `${String(d.percentage).replace(/%$/, "")}%`
      : "";

  await db.insert(verificationRegistry).values({
    verificationNo: formattedNo,
    copyType: d.copyType,
    dateIssued: nowStamp,
    observationDate: obsDate,
    campus: d.campus,
    section: d.section,
    teacher: d.teacher,
    subject: d.subject,
    className: d.className,
    lessonTitle: d.lessonTitle,
    observerName: d.observer,
    observerTitle: d.observerTitle,
    aggregateScore: aggScore,
    percentage: pctStr,
    status: "Valid",
    notes: "",
    downloadCount: 1,
    lastDownloaded: nowStamp,
    rowHash: `app:ver:${formattedNo}`,
    sourceSheet: "App",
    importedAt: nowStamp,
  });

  return NextResponse.json({
    success: true,
    verificationNo: formattedNo,
    copyType: d.copyType,
    status: "Valid",
    downloadCount: 1,
    reused: false,
  });
}
