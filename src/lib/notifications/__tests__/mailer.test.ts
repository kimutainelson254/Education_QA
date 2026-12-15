import test from "node:test";
import assert from "node:assert/strict";
import {
  buildInvitationEmailContent,
  buildSignedMailerPayload,
  parseMailerResponse,
  sha256Hex,
  signMailerBody,
} from "../mailer.ts";

test("buildSignedMailerPayload creates canonical HMAC-SHA256 signature verifiable by Apps Script", async () => {
  const secret = "test-mailer-secret-0123456789abcdef";
  const built = await buildSignedMailerPayload(secret, {
    to: "DEMO.TEST.Officer@elmischools.com ",
    subject: "DEMO TEST Subject",
    htmlBody: "<p>Hello</p>",
    textBody: "Hello",
    sentAt: "2026-12-15T18:00:00.000Z",
  });

  const body = JSON.parse(built.payloadStr) as {
    to: string;
    subject: string;
    htmlBody: string;
    textBody: string;
    sentAt: string;
    sig: string;
  };
  assert.equal(body.to, "demo.test.officer@elmischools.com");

  const expectedCanonical = [
    body.sentAt,
    body.to,
    await sha256Hex(body.subject),
    await sha256Hex(body.htmlBody),
    await sha256Hex(body.textBody),
  ].join("|");
  const expectedSig = await signMailerBody(secret, expectedCanonical);
  assert.equal(body.sig, expectedSig);
});

test("parseMailerResponse detects HTML permission pages and JSON error responses even on HTTP 200", () => {
  const htmlRes = parseMailerResponse(200, "text/html; charset=utf-8", "<!DOCTYPE html><html>Sign in</html>");
  assert.equal(htmlRes.ok, false);
  assert.match(htmlRes.error || "", /HTML page instead of JSON/);

  const deniedRes = parseMailerResponse(200, "application/json", JSON.stringify({ ok: false, error: "Invalid mailer signature." }));
  assert.equal(deniedRes.ok, false);
  assert.equal(deniedRes.error, "Invalid mailer signature.");

  const okRes = parseMailerResponse(200, "application/json", JSON.stringify({ ok: true, remainingQuota: 99 }));
  assert.equal(okRes.ok, true);
  assert.equal(okRes.remainingQuota, 99);
});

test("buildInvitationEmailContent formats DMY expiry, role, and login_hint URL safely", () => {
  const mail = buildInvitationEmailContent({
    recipientEmail: "demo.test.invitee@elmischools.com",
    recipientName: "DEMO TEST Invitee",
    role: "QUASO",
    section: "Lower Primary",
    sectionHead: true,
    campusScope: "Main KG",
    dailyTarget: 3,
    expiresAt: "2026-12-22T18:00:00.000Z",
    signInUrl: "https://quaso-dashboard-staging.kimutainelson254.workers.dev/api/auth/google?login_hint=demo.test.invitee%40elmischools.com",
    invitedByEmail: "hod@elmischools.com",
  });

  assert.match(mail.textBody, /22\/12\/2026/);
  assert.match(mail.textBody, /QUASO · Section Head \(Lower Primary\)/);
  assert.match(mail.htmlBody, /Sign in with Google/);
  assert.match(mail.htmlBody, /Main KG/);
});
