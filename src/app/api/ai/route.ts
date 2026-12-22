import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { requireAuthorizedUser } from "@/lib/auth/permissions";
import { runGeminiRequest } from "@/lib/ai/gemini";

const AiRequestSchema = z.object({
  mode: z.enum(["polish", "draft_section", "draft_full", "suggest_iqa_plan"]),
  reportType: z.string().trim().min(1).max(60),
  fieldName: z.string().trim().max(60).optional(),
  fields: z.record(z.string(), z.string()).optional(),
  promptContext: z.string().trim().max(12000).optional(),
  scrubRoster: z.boolean().optional().default(true),
});

function normalizeFieldVal(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (Array.isArray(v)) {
    return v
      .map((item) => (typeof item === "string" ? item.trim() : JSON.stringify(item)))
      .filter(Boolean)
      .join("\n");
  }
  return v == null ? "" : String(v).trim();
}

function tryJsonParseObject(candidate: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(candidate) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // try cleaning trailing commas before closing brace/bracket
    try {
      const noTrailing = candidate.replace(/,\s*([}\]])/g, "$1");
      const parsed = JSON.parse(noTrailing) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function parseAiJsonFields(rawText: string, expectedKeys: string[] = []): Record<string, string> {
  const stripped = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let obj = tryJsonParseObject(stripped);
  if (!obj) {
    const start = stripped.indexOf("{");
    const end = stripped.lastIndexOf("}");
    if (start !== -1 && end > start) {
      obj = tryJsonParseObject(stripped.slice(start, end + 1));
    }
  }

  // Fallback for truncated or unclosed JSON objects: recover complete "key": "value" string pairs.
  if (!obj && expectedKeys.length > 0) {
    const recovered: Record<string, string> = {};
    for (const key of expectedKeys) {
      const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(`"${escapedKey}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, "s");
      const m = stripped.match(rx);
      if (m && typeof m[1] === "string") {
        try {
          recovered[key] = JSON.parse(`"${m[1]}"`) as string;
        } catch {
          recovered[key] = m[1].replace(/\\n/g, "\n").replace(/\\"/g, '"').trim();
        }
      }
    }
    if (Object.keys(recovered).length > 0) return recovered;
  }

  if (!obj) {
    throw new Error("No JSON object found");
  }

  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = normalizeFieldVal(v);
  }
  return out;
}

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

    const runPolish = (tight: boolean) =>
      runGeminiRequest(env, {
        userEmail: auth.user.email,
        reportType: d.reportType,
        fieldName: "polishFullReport",
        jsonMode: true,
        scrubRoster: false,
        prompt: `${
          tight
            ? "Keep each polished field concise (max 3 short sentences) and ensure valid escaped JSON with no raw newlines inside strings.\n\n"
            : ""
        }Polish every field in the JSON below according to Strict Fact Lock rules. Return ONLY one valid JSON object with these exact string keys: ${JSON.stringify(
          keys
        )}\n\nINPUT JSON:\n${JSON.stringify(cleanFields)}`,
      });

    const res = await runPolish(false);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });

    try {
      const parsedOut = parseAiJsonFields(res.text, keys);
      return NextResponse.json({ ok: true, model: res.model, fields: parsedOut });
    } catch {
      const retry = await runPolish(true);
      if (retry.ok) {
        try {
          const parsedRetry = parseAiJsonFields(retry.text, keys);
          return NextResponse.json({ ok: true, model: retry.model, fields: parsedRetry });
        } catch {
          // fall through
        }
      }
      return NextResponse.json(
        { error: "AI reply was cut short before finishing JSON. Try again or draft individual sections." },
        { status: 502 }
      );
    }
  }

  if (d.mode === "draft_full") {
    const expectedKeys = Object.keys(d.fields || {});
    if (expectedKeys.length === 0) {
      return NextResponse.json(
        { error: "Specify which report fields should be drafted." },
        { status: 400 }
      );
    }

    const runFullDraft = (tight: boolean) =>
      runGeminiRequest(env, {
        userEmail: auth.user.email,
        reportType: d.reportType,
        fieldName: d.fieldName || "draftFullReport",
        jsonMode: true,
        scrubRoster: d.scrubRoster,
        prompt: `Draft each requested Quality Assurance report field in clear British English from the verified metrics and notes below. Do not invent facts, numbers, or learner names. Keep each field concise (${
          tight ? "1–2 short sentences max" : "2–4 concise sentences or brief bullet lines"
        }) and return ONLY one valid JSON object mapping each key to a plain text string.\n\nExact keys: ${JSON.stringify(
          expectedKeys
        )}\n\nINPUT FIELDS:\n${JSON.stringify(d.fields || {})}\n\nVERIFIED DATA CONTEXT:\n${
          (d.promptContext || "No extra context supplied.").slice(0, tight ? 3500 : 12000)
        }`,
      });

    const res = await runFullDraft(false);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });

    try {
      const parsedOut = parseAiJsonFields(res.text, expectedKeys);
      return NextResponse.json({ ok: true, model: res.model, fields: parsedOut });
    } catch {
      const retry = await runFullDraft(true);
      if (retry.ok) {
        try {
          const parsedRetry = parseAiJsonFields(retry.text, expectedKeys);
          return NextResponse.json({ ok: true, model: retry.model, fields: parsedRetry });
        } catch {
          // fall through
        }
      }
      return NextResponse.json(
        { error: "AI reply was cut short while drafting JSON. Try again or draft individual sections." },
        { status: 502 }
      );
    }
  }

  if (d.mode === "suggest_iqa_plan") {
    const res = await runGeminiRequest(env, {
      userEmail: auth.user.email,
      reportType: d.reportType,
      fieldName: d.fieldName || "suggestIqaPlan",
      jsonMode: true,
      scrubRoster: d.scrubRoster,
      prompt: `Based strictly on the IQA department challenges and context below, propose 3 to 6 concrete follow-up plan items for next month. Do not invent campus names or dates not justified by the context (leave "date" as "" if no specific date is established, or use YYYY-MM-DD when a clear target date applies). Return ONLY one valid JSON object matching this exact schema: {"plans":[{"activity":"...","where":"exact campus label or Cross-campus","date":"","owner":"Head of IQA or specific QUASO role"}]}\n\nCONTEXT:\n${(
        d.promptContext || "No challenges supplied."
      ).slice(0, 9000)}`,
    });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
    const stripped = res.text
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    let parsedObj = tryJsonParseObject(stripped);
    if (!parsedObj) {
      const a = stripped.indexOf("{");
      const b = stripped.lastIndexOf("}");
      if (a !== -1 && b > a) parsedObj = tryJsonParseObject(stripped.slice(a, b + 1));
    }
    const rawPlans = parsedObj && Array.isArray(parsedObj.plans) ? parsedObj.plans : [];
    const plans = rawPlans
      .map((item) => {
        const rec = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
        return {
          activity: normalizeFieldVal(rec.activity),
          where: normalizeFieldVal(rec.where),
          date: /^\d{4}-\d{2}-\d{2}$/.test(normalizeFieldVal(rec.date))
            ? normalizeFieldVal(rec.date)
            : "",
          owner: normalizeFieldVal(rec.owner),
        };
      })
      .filter((p) => p.activity)
      .slice(0, 8);
    if (plans.length === 0) {
      return NextResponse.json(
        { error: "AI did not return valid plan suggestions. Please try again." },
        { status: 502 }
      );
    }
    return NextResponse.json({ ok: true, model: res.model, plans });
  }

  const res = await runGeminiRequest(env, {
    userEmail: auth.user.email,
    reportType: d.reportType,
    fieldName: d.fieldName || "draftSection",
    jsonMode: false,
    scrubRoster: d.scrubRoster,
    prompt: d.promptContext || "Summarise the supplied QA metrics cleanly.",
  });

  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
  return NextResponse.json({ ok: true, model: res.model, text: res.text });
}
