import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/audit";

function isConstantTimeEqual(provided: string, expected?: string): boolean {
  if (!expected || !expected.trim() || !provided) return false;
  const exp = expected.trim();
  if (provided.length !== exp.length) return false;
  let diff = 0;
  for (let i = 0; i < exp.length; i++) {
    diff |= provided.charCodeAt(i) ^ exp.charCodeAt(i);
  }
  return diff === 0;
}

export async function POST(request: NextRequest) {
  const env = await getEnv();

  if (env.AUTH_LIMITER) {
    const ip = request.headers.get("cf-connecting-ip") || "local";
    const { success } = await env.AUTH_LIMITER.limit({ key: `v1:freellm:${ip}` });
    if (!success) {
      return NextResponse.json({ ok: false, error: "Rate limit exceeded." }, { status: 429 });
    }
  }

  let body: { action?: string; apiKey?: string; url?: string } = {};
  try {
    body = (await request.json()) as { action?: string; apiKey?: string; url?: string };
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload." }, { status: 400 });
  }

  if (body.action && body.action !== "updateFreeLlmUrl") {
    return NextResponse.json({ ok: false, error: "Unsupported action." }, { status: 400 });
  }

  const headerKey =
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    request.headers.get("x-api-key") ||
    "";
  const providedKey = String(headerKey || body.apiKey || "").trim();

  if (!isConstantTimeEqual(providedKey, env.FREELLMAPI_API_KEY)) {
    return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  }

  const cleanUrl = String(body.url || "").trim().replace(/\/+$/, "");
  if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?$/i.test(cleanUrl)) {
    return NextResponse.json({ ok: false, error: "Invalid HTTPS URL." }, { status: 400 });
  }

  const db = getDb(env.DB);
  const nowIso = new Date().toISOString();
  await db
    .insert(appSettings)
    .values({
      key: "freellmapi_url",
      valueJson: JSON.stringify(cleanUrl),
      updatedBy: "FreeLLMAPI-Tunnel",
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        valueJson: JSON.stringify(cleanUrl),
        updatedBy: "FreeLLMAPI-Tunnel",
        updatedAt: nowIso,
      },
    });

  await recordAudit(env.DB, {
    actorEmail: "system:freellmapi-tunnel",
    action: "freellmapi_tunnel_updated",
    entityType: "app_settings",
    entityId: "freellmapi_url",
    newValue: { url: cleanUrl },
  });

  return NextResponse.json({ ok: true, url: cleanUrl });
}
