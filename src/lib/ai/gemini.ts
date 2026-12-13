import { and, gte, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { aiLogs, teachers } from "@/db/schema";
import type { QuasoEnv } from "@/lib/env";
import { getAllSettings } from "@/lib/settings/store";
import { scrubNamesForAi, todayNairobiIso } from "@/lib/qa/rules";

const PREFERRED_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3.0-flash",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-flash-latest",
  "gemini-2.0-flash",
];

const MODEL_EXCLUDE_RE =
  /(tts|image|thinking|audio|live|native|robotics|computer|customtools|embedding|aqa|imagen|veo)/i;

let cachedModelList: { keyHint: string; fetchedAt: number; models: string[] } | null = null;

function parseGeminiVersion(name: string): number {
  const m = name.match(/gemini-(\d+(?:\.\d+)?)/i);
  return m ? parseFloat(m[1]) : 0;
}

function rankGeminiModels(models: Array<{ name?: string; supportedGenerationMethods?: string[] }>): string[] {
  const usable = models
    .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
    .map((m) => String(m.name || "").replace(/^models\//, "").trim())
    .filter((name) => name && /^gemini/i.test(name) && !MODEL_EXCLUDE_RE.test(name));

  const flashOnly = usable.filter((name) => /flash/i.test(name));
  const pool = flashOnly.length > 0 ? flashOnly : usable;

  return [...new Set(pool)].sort((a, b) => {
    const idxA = PREFERRED_MODELS.indexOf(a);
    const idxB = PREFERRED_MODELS.indexOf(b);
    if (idxA !== -1 || idxB !== -1) {
      if (idxA === -1) return 1;
      if (idxB === -1) return -1;
      return idxA - idxB;
    }
    const verDiff = parseGeminiVersion(b) - parseGeminiVersion(a);
    if (verDiff !== 0) return verDiff;
    const aLite = /lite/i.test(a) ? 1 : 0;
    const bLite = /lite/i.test(b) ? 1 : 0;
    if (aLite !== bLite) return aLite - bLite;
    return a.localeCompare(b);
  });
}

async function resolveGeminiModels(apiKey: string): Promise<string[]> {
  const keyHint = apiKey.slice(-6);
  if (
    cachedModelList &&
    cachedModelList.keyHint === keyHint &&
    Date.now() - cachedModelList.fetchedAt < 600_000 &&
    cachedModelList.models.length > 0
  ) {
    return cachedModelList.models;
  }

  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", {
      method: "GET",
      headers: { "x-goog-api-key": apiKey },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
      };
      const discovered = rankGeminiModels(data.models || []);
      const combined = [...new Set([...discovered, ...PREFERRED_MODELS])];
      cachedModelList = { keyHint, fetchedAt: Date.now(), models: combined };
      return combined;
    }
  } catch {
    // Fall back to static list if listing models fails temporarily.
  }

  return PREFERRED_MODELS;
}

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

  const modelsToTry = await resolveGeminiModels(apiKey);
  let lastError = "Could not reach Gemini service.";
  for (const model of modelsToTry) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent`;
      const thinkingConfig = /gemini-[3-9]/i.test(model)
        ? { thinkingLevel: "low" }
        : /gemini-2\.5/i.test(model)
          ? { thinkingBudget: 0 }
          : undefined;

      const makeBody = (withThinking: boolean) =>
        JSON.stringify({
          systemInstruction: { parts: [{ text: STRICT_FACT_LOCK_SYSTEM }] },
          contents: [{ role: "user", parts: [{ text: finalPrompt }] }],
          generationConfig: {
            maxOutputTokens: params.jsonMode ? 8192 : 3500,
            temperature: 0.3,
            ...(params.jsonMode ? { responseMimeType: "application/json" } : {}),
            ...(withThinking && thinkingConfig ? { thinkingConfig } : {}),
          },
        });

      let res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: makeBody(true),
      });

      if (res.status === 400 && thinkingConfig) {
        res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: makeBody(false),
        });
      }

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

      let detail = "";
      try {
        const errBody = (await res.json()) as { error?: { message?: string } };
        detail = errBody.error?.message ? ` (${errBody.error.message})` : "";
      } catch {
        // Ignore non-JSON error body.
      }

      if (res.status === 401 || res.status === 403 || (res.status === 400 && /api key/i.test(detail))) {
        lastError = `Gemini rejected the API key (HTTP ${res.status})${detail}. Check LLM_API_KEY permissions.`;
        break;
      }
      if (res.status === 404) {
        cachedModelList = null;
      }
      lastError = `Gemini returned HTTP ${res.status} on ${model}${detail}.`;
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
