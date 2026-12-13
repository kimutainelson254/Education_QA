import { and, gte, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { aiLogs, teachers } from "@/db/schema";
import type { QuasoEnv } from "@/lib/env";
import { getAllSettings } from "@/lib/settings/store";
import { scrubNamesForAi, todayNairobiIso } from "@/lib/qa/rules";

const PREFERRED_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
];

const STRICT_FACT_LOCK_SYSTEM =
  "You are assisting Quality Assurance and Standards Officers (QUASO) at ELM International Schools write clear, direct, plain-English reports in British English. " +
  "Rules: (1) Fix grammar, spelling, punctuation, and fragmented notes cleanly without corporate jargon or clichés. " +
  "(2) STRICT FACT LOCK: Never change teacher names, observer names, dates, campuses, sections, lesson counts, scores, percentages, late bus counts, or rating labels (Good, Fair, Poor). " +
  "(3) Never invent facts or mention learner names. Return ONLY valid JSON matching the exact input keys when JSON output is requested, or plain text with no preamble otherwise.";

export async function runGeminiRequest(
  env: QuasoEnv,
  params: {
    userEmail: string;
    reportType: string;
    fieldName: string;
    prompt: string;
    jsonMode?: boolean;
    scrubRoster?: boolean;
  }
): Promise<{ ok: true; text: string; model: string } | { ok: false; error: string }> {
  const apiKey = env.LLM_API_KEY;
  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();
  const todayStart = `${todayNairobiIso()}T00:00:00`;

  if (!apiKey) {
    await db.insert(aiLogs).values({
      id: crypto.randomUUID(),
      timestamp: nowIso,
      userEmail: params.userEmail,
      reportType: params.reportType,
      fieldName: params.fieldName,
      result: "no_api_key",
      promptSizeChars: params.prompt.length,
      modelUsed: null,
      rowHash: `app:ai:${nowIso}`,
      sourceSheet: "App",
      importedAt: nowIso,
    });
    return {
      ok: false,
      error:
        "AI drafting is not configured yet (LLM_API_KEY Worker secret is missing). Ask the owner to add it with wrangler secret put LLM_API_KEY, then try again. Your existing notes were kept.",
    };
  }

  if (env.AI_LIMITER) {
    const { success } = await env.AI_LIMITER.limit({ key: `ai:${params.userEmail}` });
    if (!success) {
      return {
        ok: false,
        error: "Too many AI requests in a short window. Wait one minute and try again.",
      };
    }
  }

  const [{ values: settings }, usedTodayRows, rosterRows] = await Promise.all([
    getAllSettings(env.DB),
    db
      .select({ id: aiLogs.id })
      .from(aiLogs)
      .where(and(eq(aiLogs.userEmail, params.userEmail), gte(aiLogs.timestamp, todayStart))),
    params.scrubRoster
      ? db.select({ name: teachers.name }).from(teachers)
      : Promise.resolve([]),
  ]);

  const dailyCap = settings.thresholds.aiDailyCap || 30;
  if (usedTodayRows.length >= dailyCap) {
    return {
      ok: false,
      error: `Daily AI limit reached (${dailyCap} requests today). Your existing text was kept untouched.`,
    };
  }

  const finalPrompt = params.scrubRoster
    ? scrubNamesForAi(params.prompt, rosterRows.map((r) => r.name))
    : params.prompt;

  let lastError = "Could not reach Gemini service.";
  for (const model of PREFERRED_MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: STRICT_FACT_LOCK_SYSTEM }] },
          contents: [{ role: "user", parts: [{ text: finalPrompt }] }],
          generationConfig: {
            maxOutputTokens: 3500,
            temperature: 0.3,
            ...(params.jsonMode ? { responseMimeType: "application/json" } : {}),
          },
        }),
      });

      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = (json.candidates?.[0]?.content?.parts || [])
          .map((p) => p.text || "")
          .join("\n")
          .trim();

        await db.insert(aiLogs).values({
          id: crypto.randomUUID(),
          timestamp: nowIso,
          userEmail: params.userEmail,
          reportType: params.reportType,
          fieldName: params.fieldName,
          result: text ? "ok" : "empty",
          promptSizeChars: finalPrompt.length,
          modelUsed: model,
          rowHash: `app:ai:${nowIso}`,
          sourceSheet: "App",
          importedAt: nowIso,
        });

        if (text) return { ok: true, text, model };
        lastError = "Gemini returned an empty reply.";
        break;
      }

      if (res.status === 400 || res.status === 401 || res.status === 403) {
        lastError = `Gemini rejected the request (HTTP ${res.status}). Check LLM_API_KEY permissions.`;
        break;
      }
      lastError = `Gemini returned HTTP ${res.status} on ${model}.`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Network error calling Gemini.";
    }
  }

  await db.insert(aiLogs).values({
    id: crypto.randomUUID(),
    timestamp: nowIso,
    userEmail: params.userEmail,
    reportType: params.reportType,
    fieldName: params.fieldName,
    result: "error",
    promptSizeChars: finalPrompt.length,
    modelUsed: null,
    rowHash: `app:ai:${nowIso}`,
    sourceSheet: "App",
    importedAt: nowIso,
  });

  return { ok: false, error: lastError };
}
