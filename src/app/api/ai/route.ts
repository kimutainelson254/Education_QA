import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { runGeminiRequest } from "@/lib/ai/gemini";

const AiRequestSchema = z.object({
  mode: z.enum(["polish", "draft_section"]),
  reportType: z.string().trim().min(1).max(60),
  fields: z.record(z.string(), z.string()).optional(),
  promptContext: z.string().trim().max(8000).optional(),
  scrubRoster: z.boolean().optional().default(true),
});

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

  const parsed = AiRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid AI request fields." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (d.mode === "polish") {
    const cleanFields: Record<string, string> = {};
    for (const [k, v] of Object.entries(d.fields || {})) {
      if (v.trim()) cleanFields[k] = v.trim().slice(0, 6000);
    }
    const keys = Object.keys(cleanFields);
    if (keys.length === 0) {
      return NextResponse.json(
        { error: "Enter text in at least one narrative field before polishing." },
        { status: 400 }
      );
    }

    const res = await runGeminiRequest(env, {
      userEmail: auth.user.email,
      reportType: d.reportType,
      fieldName: "polishFullReport",
      jsonMode: true,
      scrubRoster: false,
      prompt: `Polish every field in the JSON below according to Strict Fact Lock rules. Return ONLY valid JSON with these exact keys: ${JSON.stringify(
        keys
      )}\n\nINPUT JSON:\n${JSON.stringify(cleanFields)}`,
    });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });

    try {
      const parsedOut = JSON.parse(res.text) as Record<string, string>;
      return NextResponse.json({ ok: true, model: res.model, fields: parsedOut });
    } catch {
      return NextResponse.json(
        { error: "AI returned malformed JSON. Your original text was kept." },
        { status: 502 }
      );
    }
  }

  const res = await runGeminiRequest(env, {
    userEmail: auth.user.email,
    reportType: d.reportType,
    fieldName: "draftSection",
    jsonMode: false,
    scrubRoster: d.scrubRoster,
    prompt: d.promptContext || "Summarise the supplied QA metrics cleanly.",
  });

  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
  return NextResponse.json({ ok: true, model: res.model, text: res.text });
}
