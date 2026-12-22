import { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { isValidApiKey } from "@/lib/security/api-key";
import { loadIqaReportSource } from "@/lib/elm_report_api/source";
import { buildIqaMonthlyReport } from "@/lib/elm_report_api/builder";

export async function GET(request: NextRequest) {
  const env = await getEnv();

  if (env.VERIFY_LIMITER) {
    const ip = request.headers.get("cf-connecting-ip") || "local";
    const { success } = await env.VERIFY_LIMITER.limit({ key: `v1:iqa:${ip}` });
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

  const reqMonth = (request.nextUrl.searchParams.get("month") || "").trim();
  if (reqMonth && !/^\d{4}-\d{2}$/.test(reqMonth)) {
    return NextResponse.json(
      { status: "error", message: "Invalid month format. Expected YYYY-MM." },
      { status: 400 }
    );
  }

  const source = await loadIqaReportSource(env.DB, reqMonth || undefined);
  const built = buildIqaMonthlyReport(source);

  return NextResponse.json({
    status: "ok",
    month: source.month,
    prevMonth: source.prevMonth,
    source,
    preview: built,
  });
}
