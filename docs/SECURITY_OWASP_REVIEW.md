# ELM QA Dashboard — Security & OWASP Top 10 Review

**Scope:** `quaso-dashboard` (Next.js App Router on Cloudflare Workers, D1, Queues)  
**Target Environment Reviewed:** Staging (`quaso-dashboard-staging`, version `0.7.0`)  

---

## 1. OWASP Top 10 Review Summary

| OWASP Category | Controls Implemented & Verified |
| --- | --- |
| **A01 Broken Access Control** | Invite-only Google OIDC sign-in; every server component, API handler, and file download checks session + server-side role/permission (`requireAuthorizedUser`). `quaso-backup-*` downloads restricted strictly to `HOD`. Safeguarding action items restricted strictly to `HOD` and `Education Manager` across `/api/actions`, `/api/search`, `/api/department/tracker`, and `/api/exports`. Last active HOD cannot be removed, suspended, or demoted. |
| **A02 Cryptographic Failures** | HTTPS enforced with `Strict-Transport-Security` (1 year, `includeSubDomains`, `preload`). Session tokens are 256-bit cryptographic random tokens stored SHA-256 hashed in D1 behind `httpOnly`, `Secure`, `SameSite=Lax` cookies. Mailer requests signed with HMAC-SHA256. No PINs, passwords, or API keys committed in Git. |
| **A03 Injection** | All SQL queries use parameterised Drizzle ORM bindings (`src/db/schema.ts`). All request payloads are validated with Zod schemas. CSV exports escape cells and prefix leading formula characters (`=`, `+`, `-`, `@`) to mitigate Excel/Sheets formula injection. |
| **A04 Insecure Design** | Same-origin guard (`isSafeMutationRequest`) in `src/worker.ts` blocks cross-origin `POST`/`PUT`/`PATCH`/`DELETE` requests to `/api/*` with HTTP `403`, while isolating external integrations on `/api/v1/*` behind `API_KEY` header verification. File uploads (PDF & `.docx`) inspect binary magic headers (`%PDF-`, `PK\x03\x04`) and enforce size caps (`7 MB` / `5 MB`). |
| **A05 Security Misconfiguration** | Security headers applied globally in `src/worker.ts`: `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `Content-Security-Policy` (`frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `upgrade-insecure-requests`, blocking all external script origins). |
| **A06 Vulnerable & Outdated Components** | `npm audit --omit=dev` shows **0 critical and 0 high vulnerabilities** (4 moderate build-time advisories in transitive `terser` inside `@opennextjs/cloudflare`; not shipped in runtime browser bundles and not downgraded via `--force` which would break OpenNext `1.21.0`). |
| **A07 Identification & Authentication Failures** | Google OAuth 2.0 + PKCE + `state` verification + verified email check; rotates to a fresh session ID at every sign-in; enforces 7-day idle timeout (`lastSeenAt`) and 30-day absolute expiry; instant revocation on suspension, revocation, or Sign Out Everywhere. Rate limiting via Cloudflare Workers bindings on sign-in, invitations, AI drafting, exports, API endpoints, and document verification (`10`-failure 10-minute lockout). |
| **A08 Software & Data Integrity Failures** | One-way read-only Google Sheet sync with deterministic `row_hash` deduplication; 12-digit Luhn verification registry; immutable `audit_logs` on invitations, role changes, exports, file downloads, verification status updates, and backups. |
| **A09 Security Logging & Monitoring Failures** | Cloudflare Workers Observability enabled; structured `audit_logs`, `ai_logs`, `verification_logs`, and `notification_delivery_log`; friendly user error pages display reference digests only without exposing stack traces or SQL. |
| **A10 Server-Side Request Forgery (SSRF)** | Outbound server fetches target only fixed constants or Worker secrets (`accounts.google.com`, `googleapis.com`, `generativelanguage.googleapis.com`, and owner-configured `MAILER_URL`), with zero user-supplied URL fetching. |

## 2. Residual Notes

- **CSP `script-src 'unsafe-inline'`:** Required strictly for Next.js App Router inline RSC hydration payloads (`self.__next_f.push`); all third-party script hosts remain blocked (`default-src 'self'`).
- **Scheduled Maintenance:** Re-run `npm audit` monthly and track `@opennextjs/cloudflare` upstream updates for build-time `terser` cleanups.
