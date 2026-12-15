import { formatDateDMY } from "../qa/date-format.ts";

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function signMailerBody(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Signs an outbound mail job using a canonical digest of its fields and embeds
 * the HMAC-SHA256 signature inside the JSON payload (required because Google Apps
 * Script `doPost(e)` cannot inspect HTTP request headers).
 */
export async function buildSignedMailerPayload(
  secret: string,
  input: {
    to: string;
    subject: string;
    htmlBody?: string;
    textBody?: string;
    sentAt?: string;
  }
): Promise<{
  payloadStr: string;
  sig: string;
  canonical: string;
  sentAt: string;
}> {
  const to = input.to.trim().toLowerCase();
  const subject = input.subject;
  const htmlBody = input.htmlBody || "";
  const textBody = input.textBody || "";
  const sentAt = input.sentAt || new Date().toISOString();

  const [subjectHash, htmlHash, textHash] = await Promise.all([
    sha256Hex(subject),
    sha256Hex(htmlBody),
    sha256Hex(textBody),
  ]);

  const canonical = `${sentAt}|${to}|${subjectHash}|${htmlHash}|${textHash}`;
  const sig = await signMailerBody(secret, canonical);
  const payloadStr = JSON.stringify({
    to,
    subject,
    htmlBody,
    textBody,
    sentAt,
    sig,
  });

  return { payloadStr, sig, canonical, sentAt };
}

/**
 * Parses a Google Apps Script or HTTP mailer response.
 * Note that Apps Script Web Apps return HTTP 200 even on `{ ok: false }` errors
 * or when deployment permissions serve a Google sign-in HTML page.
 */
export function parseMailerResponse(
  status: number,
  contentType: string | null,
  rawText: string
): { ok: boolean; error?: string; remainingQuota?: number } {
  const trimmed = rawText.trim();
  const looksHtml =
    (contentType || "").toLowerCase().includes("text/html") ||
    trimmed.startsWith("<!DOCTYPE") ||
    trimmed.startsWith("<html") ||
    trimmed.startsWith("<HTML");

  if (looksHtml) {
    return {
      ok: false,
      error:
        "Mailer returned an HTML page instead of JSON. Deploy the Apps Script web app with 'Who has access' set to 'Anyone' and copy its /exec URL into MAILER_URL.",
    };
  }

  let parsed: { ok?: boolean; error?: string; remainingQuota?: number } | null = null;
  if (trimmed) {
    try {
      parsed = JSON.parse(trimmed) as { ok?: boolean; error?: string; remainingQuota?: number };
    } catch {
      parsed = null;
    }
  }

  if (status < 200 || status >= 300) {
    return {
      ok: false,
      error: parsed?.error || `Mailer returned HTTP ${status}.`,
    };
  }

  if (!parsed) {
    return {
      ok: false,
      error: "Mailer returned an empty or non-JSON response.",
    };
  }

  if (parsed.ok !== true) {
    return {
      ok: false,
      error: parsed.error || "Mailer rejected the request.",
    };
  }

  return {
    ok: true,
    remainingQuota: typeof parsed.remainingQuota === "number" ? parsed.remainingQuota : undefined,
  };
}

export function escapeEmailHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildInvitationEmailContent(params: {
  recipientEmail: string;
  recipientName: string;
  role: string;
  section?: string | null;
  sectionHead?: boolean;
  campusScope?: string | null;
  dailyTarget?: number | null;
  expiresAt: string;
  signInUrl: string;
  invitedByEmail: string;
}): {
  subject: string;
  textBody: string;
  htmlBody: string;
} {
  const recipientEmail = params.recipientEmail.trim().toLowerCase();
  const expiresLabel = formatDateDMY(params.expiresAt.slice(0, 10));
  const roleLabel = `${params.role}${params.sectionHead ? " · Section Head" : ""}${
    params.section ? ` (${params.section})` : ""
  }`;
  const scopeLabel = params.campusScope?.trim() || "All campuses";
  const targetLine =
    typeof params.dailyTarget === "number" && (params.role === "HOD" || params.role === "QUASO")
      ? `Daily lesson target: ${params.dailyTarget}`
      : "";

  const subject = "Invitation to ELM International Schools QA Dashboard";

  const textBody = [
    `Hello ${params.recipientName},`,
    "",
    `You have been invited by ${params.invitedByEmail} to join the ELM International Schools Quality Assurance & Standards Department Dashboard.`,
    "",
    `Role: ${roleLabel}`,
    `Campus scope: ${scopeLabel}`,
    ...(targetLine ? [targetLine] : []),
    `Invited Google account: ${recipientEmail}`,
    `Invitation expires: ${expiresLabel}`,
    "",
    "Sign in with Google using this link:",
    params.signInUrl,
    "",
    `Important: on the Google sign-in screen, choose ${recipientEmail}.`,
    "Once signed in, you can install the dashboard as an app on your phone or computer from the browser prompt.",
  ].join("\n");

  const htmlBody = `
    <div style="font-family:Arial,Helvetica,sans-serif;color:#18153A;max-width:580px;margin:0 auto;border:1px solid #E2E1EC;border-radius:14px;overflow:hidden;background:#FFFFFF">
      <div style="background:#1B1361;padding:20px 24px;color:#FFFFFF">
        <div style="font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#F3D9A6;font-weight:bold">
          ELM International Schools
        </div>
        <h2 style="margin:6px 0 0 0;font-size:18px;font-weight:bold;color:#FFFFFF">
          Quality Assurance &amp; Standards Department
        </h2>
      </div>
      <div style="padding:24px;line-height:1.6;font-size:14px">
        <p style="margin-top:0">Hello <strong>${escapeEmailHtml(params.recipientName)}</strong>,</p>
        <p>
          You have been invited by <strong>${escapeEmailHtml(params.invitedByEmail)}</strong> to access the
          <strong>ELM QA Dashboard</strong>.
        </p>
        <div style="background:#F7F7FB;border:1px solid #E2E1EC;border-radius:10px;padding:14px 16px;margin:16px 0;font-size:13px">
          <div><strong>Role:</strong> ${escapeEmailHtml(roleLabel)}</div>
          <div><strong>Campus scope:</strong> ${escapeEmailHtml(scopeLabel)}</div>
          ${targetLine ? `<div><strong>${escapeEmailHtml(targetLine)}</strong></div>` : ""}
          <div><strong>Invited Google account:</strong> ${escapeEmailHtml(recipientEmail)}</div>
          <div><strong>Expires on:</strong> ${escapeEmailHtml(expiresLabel)}</div>
        </div>
        <p style="margin:22px 0">
          <a href="${escapeEmailHtml(params.signInUrl)}" style="background:#1B1361;color:#FFFFFF;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold;display:inline-block">
            Sign in with Google
          </a>
        </p>
        <p style="font-size:13px;color:#55536B">
          Make sure you select <strong>${escapeEmailHtml(recipientEmail)}</strong> on the Google sign-in screen.
        </p>
        <p style="font-size:12px;color:#55536B;word-break:break-all">
          If the button does not open, copy and paste this link:<br />
          <a href="${escapeEmailHtml(params.signInUrl)}" style="color:#1B1361">${escapeEmailHtml(params.signInUrl)}</a>
        </p>
      </div>
    </div>
  `.trim();

  return { subject, textBody, htmlBody };
}
