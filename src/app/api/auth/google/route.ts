import { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { buildGoogleAuthUrl, generateRandomBase64Url } from "@/lib/auth/google";

export async function GET(request: NextRequest) {
  const env = await getEnv();
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    const url = new URL("/", request.url);
    url.searchParams.set("authError", "missing_google_config");
    return NextResponse.redirect(url);
  }

  if (env.AUTH_LIMITER) {
    const ip = request.headers.get("cf-connecting-ip") || "local";
    const { success } = await env.AUTH_LIMITER.limit({ key: `signin:${ip}` });
    if (!success) {
      const url = new URL("/", request.url);
      url.searchParams.set("authError", "rate_limited");
      return NextResponse.redirect(url);
    }
  }

  const reqUrl = new URL(request.url);
  const rawHint = (reqUrl.searchParams.get("login_hint") || "").trim().toLowerCase();
  const loginHint = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawHint) ? rawHint : undefined;

  const state = generateRandomBase64Url(24);
  const codeVerifier = generateRandomBase64Url(32);
  const origin = reqUrl.origin;
  const redirectUri = `${origin}/api/auth/callback/google`;

  const authUrl = await buildGoogleAuthUrl({
    clientId: env.GOOGLE_CLIENT_ID,
    redirectUri,
    state,
    codeVerifier,
    loginHint,
  });

  const isHttps = origin.startsWith("https://");
  const cookieOpts = {
    httpOnly: true,
    secure: isHttps,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 600,
  };

  const res = NextResponse.redirect(authUrl);
  res.cookies.set("quaso_oauth_state", state, cookieOpts);
  res.cookies.set("quaso_oauth_verifier", codeVerifier, cookieOpts);
  return res;
}
