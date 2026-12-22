import type { NextRequest } from "next/server";

/** Timing-safe validation for `x-api-key` or `Authorization: Bearer <key>` against an expected secret. */
export function isValidApiKey(request: NextRequest, expectedKey?: string): boolean {
  if (!expectedKey || !expectedKey.trim()) return false;
  const headerKey =
    request.headers.get("x-api-key") ||
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    "";
  if (headerKey.length !== expectedKey.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedKey.length; i++) {
    diff |= headerKey.charCodeAt(i) ^ expectedKey.charCodeAt(i);
  }
  return diff === 0;
}
