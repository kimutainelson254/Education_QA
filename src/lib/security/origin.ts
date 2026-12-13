/**
 * Pure origin check for browser state-changing requests (POST/PUT/PATCH/DELETE).
 * Machine-to-machine endpoints under /api/v1/* authenticate via API_KEY instead.
 */

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function isSafeMutationRequest(params: {
  method: string;
  pathname: string;
  originHeader: string | null;
  refererHeader: string | null;
  requestUrl: string;
}): { ok: boolean; reason?: string } {
  const method = params.method.toUpperCase();
  if (SAFE_METHODS.has(method)) return { ok: true };

  // /api/v1/* routes use x-api-key header authentication, not browser cookies
  if (params.pathname.startsWith("/api/v1/")) return { ok: true };

  // Non-API routes (e.g. Next.js Server Actions have built-in Origin checks)
  if (!params.pathname.startsWith("/api/")) return { ok: true };

  let expectedOrigin: string;
  try {
    expectedOrigin = new URL(params.requestUrl).origin;
  } catch {
    return { ok: false, reason: "Invalid request URL." };
  }

  const candidate = params.originHeader || params.refererHeader;
  if (!candidate) {
    return {
      ok: false,
      reason: "Missing Origin header on state-changing API request.",
    };
  }

  try {
    const actualOrigin = new URL(candidate).origin;
    if (actualOrigin !== expectedOrigin) {
      return {
        ok: false,
        reason: `Origin mismatch (${actualOrigin} !== ${expectedOrigin}).`,
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "Malformed Origin or Referer header." };
  }
}
