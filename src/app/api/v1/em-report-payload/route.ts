import { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { getStoredEmPayload } from "@/lib/qa/em-compute";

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
    const { success } = await env.VERIFY_LIMITER.limit({ key: `v1:em:${ip}` });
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

  const res = await getStoredEmPayload(env.DB, reqMonth || undefined);
  return NextResponse.json({
    status: "ok",
    source: res.source,
    month: res.row?.month || reqMonth || res.data?.month || "",
    updatedAt: res.row?.updatedAt || null,
    updatedBy: res.row?.updatedBy || null,
    data: res.data,
  });
}
