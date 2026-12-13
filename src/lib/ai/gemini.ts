import { and, gte, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { aiLogs, appSettings, teachers } from "@/db/schema";
import type { QuasoEnv } from "@/lib/env";
import { getAllSettings } from "@/lib/settings/store";
import { scrubNamesForAi, todayNairobiIso } from "@/lib/qa/rules";

const FREELLM_PREFERRED = [
  "nemotron-3.5-lightning",
  "qwen3.8-27b",
  "qwen3.6-27b",
  "qwen3.5-397b",
  "llama-3.3-70b",
  "mistral-small-3.2-24b",
  "gpt-oss-120b",
  "nemotron-3-nano-omni-reasoning",
  "qwen3.5-9b",
];

const REASONING_EFFORT_MODELS = /^(qwen3\.|nemotron-3)/i;

function normalizeFreeLlmBaseUrl(raw?: string | null): string {
  return String(raw || "")
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/v1beta\/models$/i, "")
    .replace(/\/v1beta$/i, "")
    .replace(/\/v1$/i, "");
}

function buildSystemInstruction(jsonMode?: boolean): string {
  const base =
    "You are assisting Quality Assurance and Standards Officers (QUASO) at ELM International Schools write clear, direct, plain-English reports in British English. " +
    "Rules: (1) Fix grammar, spelling, punctuation, and fragmented notes cleanly without corporate jargon or clichés. " +
    "(2) STRICT FACT LOCK: Never change teacher names, observer names, dates, campuses, sections, lesson counts, scores, percentages, late bus counts, or rating labels (Good, Fair, Poor). " +
    "(3) Never invent facts or mention learner names. ";
  return jsonMode
    ? base +
        "(4) Return ONLY one valid JSON object matching the exact requested keys, with no markdown fences and no extra commentary."
    : base +
        "(4) Write natural plain-text paragraphs or concise bullet points in British English. Do NOT output curly braces {}, code fences, or internal reasoning.";
}

function cleanModelText(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
}

function looksLikeReasoningLeak(text: string): boolean {
  return /^(?:Thinking Process|Here's a thinking process|\*\*Thinking|<think>)/i.test(text);
}

function looksLikeRawJsonBlock(text: string): boolean {
  const stripped = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return /^\s*\{[\s\S]*\}\s*$/.test(stripped) && hasValidJsonObject(stripped);
}
function hasValidJsonObject(text: string): boolean {
  const clean = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const a = clean.indexOf("{");
  const b = clean.lastIndexOf("}");
  if (a === -1 || b <= a) return false;
  try {
    const parsed = JSON.parse(clean.slice(a, b + 1)) as unknown;
    return Boolean(parsed && typeof parsed === "object" && !Array.isArray(parsed));
  } catch {
    return false;
  }
}

async function resolveFreeLlmModels(
  baseUrl: string,
  freeKey: string,
  explicitModel?: string
): Promise<string[] | null> {
  if (explicitModel?.trim()) {
    // Still probe /v1/models quickly so an offline PC fails fast (<3.5s) to Gemini.
    try {
      const probe = await fetch(`${baseUrl}/v1/models?available=true`, {
        headers: { Authorization: `Bearer ${freeKey}` },
        signal: AbortSignal.timeout(3500),
      });
      if (!probe.ok) return null;
      return [explicitModel.trim()];
    } catch {
      return null;
    }
  }

  try {
    const res = await fetch(`${baseUrl}/v1/models?available=true`, {
      headers: { Authorization: `Bearer ${freeKey}` },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      data?: Array<{
        id?: string;
        available?: boolean;
        execution_status?: string;
        context_window?: number;
        context_length?: number;
      }>;
    };
    const ready = (body.data || [])
      .filter((m) => {
        if (!m?.id || m.id === "fusion" || m.id === "kilo-auto") return false;
        if (m.available === false) return false;
        if (m.execution_status && m.execution_status !== "ready") return false;
        const ctx = Number(m.context_window || m.context_length || 0);
        return ctx === 0 || ctx >= 32000;
      })
      .map((m) => String(m.id));
    const ordered = FREELLM_PREFERRED.filter((id) => ready.includes(id)).concat(
      ready.filter((id) => !FREELLM_PREFERRED.includes(id))
    );
    return (ordered.length > 0 ? ordered : FREELLM_PREFERRED).slice(0, 4);
  } catch {
    return null;
  }
}

async function tryFreeLlmGateway(params: {
  baseUrl: string;
  freeKey: string;
  explicitModel?: string;
  finalPrompt: string;
  jsonMode?: boolean;
}): Promise<{ ok: true; text: string; model: string } | { ok: false }> {
  const cleanKey = params.freeKey.trim();
  const candidates = await resolveFreeLlmModels(
    params.baseUrl,
    cleanKey,
    params.explicitModel
  );
  if (!candidates || candidates.length === 0) return { ok: false };

  const systemInstruction = buildSystemInstruction(params.jsonMode);
  const deadlineAt = Date.now() + 18_000;
  for (const model of candidates) {
    if (Date.now() > deadlineAt) break;
    const tryCall = async (withReasoningNone: boolean) => {
      const payload: Record<string, unknown> = {
        model,
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: params.finalPrompt },
        ],
        temperature: 0.3,
        max_tokens: params.jsonMode ? 4096 : 2500,
      };
      if (withReasoningNone && REASONING_EFFORT_MODELS.test(model)) {
        payload.reasoning_effort = "none";
      }
      return fetch(`${params.baseUrl}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cleanKey}`,
        },
        signal: AbortSignal.timeout(7000),
        body: JSON.stringify(payload),
      });
    };

    try {
      let res = await tryCall(true);
      if (res.status === 400 && REASONING_EFFORT_MODELS.test(model)) {
        res = await tryCall(false);
      }
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) break;
        continue;
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = cleanModelText(String(data.choices?.[0]?.message?.content || ""));
      if (!text) continue;
      if (looksLikeReasoningLeak(text)) continue;
      if (params.jsonMode && !hasValidJsonObject(text)) continue;
      if (!params.jsonMode && looksLikeRawJsonBlock(text)) continue;
      return { ok: true, text, model: `freellmapi:${model}` };
    } catch {
      // Timed out or network disconnected -> try next candidate or fall back to Gemini
    }
  }

  return { ok: false };
}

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

// System prompt builder is now buildSystemInstruction(jsonMode) above.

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
  const freeKey = env.FREELLMAPI_API_KEY;
  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();
  const todayStart = `${todayNairobiIso()}T00:00:00`;

  const storedTunnelRow = await db
    .select({ valueJson: appSettings.valueJson })
    .from(appSettings)
    .where(eq(appSettings.key, "freellmapi_url"))
    .limit(1);
  let storedTunnelUrl = "";
  if (storedTunnelRow[0]?.valueJson) {
    try {
      const parsed = JSON.parse(storedTunnelRow[0].valueJson) as unknown;
      if (typeof parsed === "string") storedTunnelUrl = parsed;
    } catch {
      storedTunnelUrl = "";
    }
  }
  const freeBaseUrl = normalizeFreeLlmBaseUrl(storedTunnelUrl || env.FREELLMAPI_URL);
  const hasFreeLlm = Boolean(freeBaseUrl && freeKey);

  if (!apiKey && !hasFreeLlm) {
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

  // Primary route: FreeLLMAPI gateway on the owner's machine (when tunnel is online),
  // automatically falling back to direct Google Gemini if offline/unreachable/invalid.
  if (hasFreeLlm && freeKey) {
    const freeRes = await tryFreeLlmGateway({
      baseUrl: freeBaseUrl,
      freeKey,
      explicitModel: env.FREELLMAPI_MODEL,
      finalPrompt,
      jsonMode: params.jsonMode,
    });
    if (freeRes.ok) {
      await db.insert(aiLogs).values({
        id: crypto.randomUUID(),
        timestamp: nowIso,
        userEmail: params.userEmail,
        reportType: params.reportType,
        fieldName: params.fieldName,
        result: "ok",
        promptSizeChars: finalPrompt.length,
        modelUsed: freeRes.model,
        rowHash: `app:ai:${nowIso}`,
        sourceSheet: "App",
        importedAt: nowIso,
      });
      return freeRes;
    }
  }

  if (!apiKey) {
    await db.insert(aiLogs).values({
      id: crypto.randomUUID(),
      timestamp: nowIso,
      userEmail: params.userEmail,
      reportType: params.reportType,
      fieldName: params.fieldName,
      result: "freellm_offline_no_gemini_key",
      promptSizeChars: finalPrompt.length,
      modelUsed: null,
      rowHash: `app:ai:${nowIso}`,
      sourceSheet: "App",
      importedAt: nowIso,
    });
    return {
      ok: false,
      error: "FreeLLMAPI gateway was unreachable and LLM_API_KEY fallback is not set.",
    };
  }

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
          systemInstruction: { parts: [{ text: buildSystemInstruction(params.jsonMode) }] },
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
