import { NextRequest, NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { observations } from "@/db/schema";
import { getEnv } from "@/lib/env";

function isValidApiKey(request: NextRequest, expectedKey?: string): boolean {
  if (!expectedKey || !expectedKey.trim()) return false;
  const headerKey =
    request.headers.get("x-api-key") ||
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    "";
  if (headerKey.length !== expectedKey.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedKey.length; i++) {
    diff |= headerKey.charCodeAt(i) ^ expectedKey.charCodeAt(i);
  }
  return diff === 0;
}

export async function GET(request: NextRequest) {
  const env = await getEnv();

  if (env.VERIFY_LIMITER) {
    const ip = request.headers.get("cf-connecting-ip") || "local";
    const { success } = await env.VERIFY_LIMITER.limit({ key: `v1:dash:${ip}` });
    if (!success) {
      return NextResponse.json(
        { status: "error", message: "Rate limit exceeded." },
        { status: 429 }
      );
    }
  }

  if (!isValidApiKey(request, env.API_KEY)) {
    return NextResponse.json(
      { status: "error", message: "Missing or invalid API_KEY header." },
      { status: 401 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const idFilter = (sp.get("id") || "").trim();
  const dateFilter = (sp.get("date") || "").trim();

  const db = getDb(env.DB);
  const rows = await db
    .select()
    .from(observations)
    .orderBy(desc(observations.observedDate), desc(observations.submittedAt));

  const filtered = rows.filter((r) => {
    if (idFilter && r.id !== idFilter) return false;
    if (dateFilter && r.observedDate !== dateFilter) return false;
    return true;
  });

  if (filtered.length === 0) {
    return NextResponse.json(
      { status: "error", tabName: "Observations", message: "No matching rows found." },
      { status: 404 }
    );
  }

  const toLegacyObj = (r: (typeof rows)[number]) => ({
    ID: r.id,
    "Submitted At": r.submittedAt || "",
    Campus: r.campus || "",
    Section: r.section || "",
    Teacher: r.teacherName || "",
    Rubric: r.rubric || "",
    "Observation Type": r.observationType || "",
    Date: r.observedDate || "",
    "Time In": r.timeIn || "",
    "Time Out": r.timeOut || "",
    Observer: r.observerName || "",
    "Observer Title": r.observerTitle || "",
    "Score Earned": r.scoreEarned ?? "",
    "Score Possible": r.scorePossible ?? "",
    Percentage: r.percentage ?? "",
    "Indicators Rated": r.indicatorsRated ?? "",
    "Indicators Excluded": r.indicatorsExcluded ?? "",
    "Indicators Not Rated": r.indicatorsNotRated ?? "",
    "General Remarks": r.generalRemarks || "",
    Subject: r.subject || "",
    Class: r.className || "",
    Topic: r.lessonTitle || "",
    Learners: r.learnersCount ?? "",
    "Rubric PDF": r.rubricPdfUrl || "",
  });

  const mapped = filtered.map(toLegacyObj);

  return NextResponse.json({
    status: "ok",
    tabName: "Observations",
    count: mapped.length,
    data: mapped[0],
    rows: mapped,
  });
}
