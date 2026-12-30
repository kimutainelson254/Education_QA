import { NextRequest, NextResponse } from "next/server";
import { SignJWT } from "jose";
import { getEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";

const DEFAULT_PD_HUB_URL = "https://elm-pd-qa-hub.kimutainelson254.workers.dev";

export async function GET(request: NextRequest) {
  const env = await getEnv();
  const user = await getSessionUser(env.DB);
  if (!user) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  const pdBase = (env.PD_HUB_BASE_URL || DEFAULT_PD_HUB_URL).replace(/\/+$/, "");
  const secret = (env.PD_SSO_SECRET || "").trim();

  // If SSO secret is not configured yet, fall back to opening /qa directly
  if (!secret) {
    return NextResponse.redirect(`${pdBase}/qa`);
  }

  const token = await new SignJWT({
    email: user.email,
    name: user.name,
    role: user.realRole || user.role,
    section: user.section || "",
    sectionHead: Boolean(user.sectionHead),
    campusScope: user.campusScope || "",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("quaso-dashboard")
    .setAudience("elm-pd-qa-hub")
    .setIssuedAt()
    .setExpirationTime("60s")
    .sign(new TextEncoder().encode(secret));

  return NextResponse.redirect(
    `${pdBase}/api/auth/sso?token=${encodeURIComponent(token)}`
  );
}
