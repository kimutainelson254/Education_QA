import { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { getSettingValue } from "@/lib/settings/store";

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const expected = (env.PD_SSO_SECRET || "").trim();
  const provided = (request.headers.get("x-pd-sso-secret") || "").trim();

  if (!expected || provided !== expected) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const calendar = await getSettingValue(env.DB, "academic_calendar");
  return NextResponse.json({ ok: true, calendar });
}
