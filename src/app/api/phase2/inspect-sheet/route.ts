import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { inspectSpreadsheetMetadataOnly } from "@/lib/sheets/client";

export async function GET() {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user || user.role !== "HOD") {
    return NextResponse.json(
      { error: "Access denied. Only the Head of QA may inspect Sheet metadata." },
      { status: user ? 403 : 401 }
    );
  }
  if (!env.GOOGLE_SA_KEY) {
    return NextResponse.json(
      { error: "GOOGLE_SA_KEY secret is not configured on this environment." },
      { status: 500 }
    );
  }

  const sheetId = env.REPORTS_SHEET_ID || "1yNbsvWFz1sRW7UW3TSkrqZ3PXEC_LKQoTFLY_Qg6uAk";
  try {
    const metadata = await inspectSpreadsheetMetadataOnly(env.GOOGLE_SA_KEY, sheetId);
    return NextResponse.json(metadata);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not inspect Google Sheet.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
