/**
 * Standalone ELM QA Dashboard Mailer Web App (Google Apps Script).
 *
 * Separate from the legacy QA Dashboard and Lesson Observation Apps Script projects.
 * Receives HMAC-SHA256 signed POST requests from the Cloudflare Worker and sends
 * transactional emails (invitations, digests, HOD alerts) via MailApp.
 *
 * Script Properties required:
 *   MAILER_KEY  - shared secret matching the Cloudflare Worker secret `MAILER_KEY`
 */

var MAX_SKEW_MS = 15 * 60 * 1000;

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function bytesToHex_(bytes) {
  return bytes
    .map(function (b) {
      var v = b < 0 ? b + 256 : b;
      return (v < 16 ? "0" : "") + v.toString(16);
    })
    .join("");
}

function sha256Hex_(value) {
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(value || ""),
    Utilities.Charset.UTF_8
  );
  return bytesToHex_(digest);
}

function hmacSha256Hex_(secret, message) {
  var sig = Utilities.computeHmacSha256Signature(
    String(message || ""),
    String(secret || ""),
    Utilities.Charset.UTF_8
  );
  return bytesToHex_(sig);
}

function constantTimeEqual_(a, b) {
  var sa = String(a || "");
  var sb = String(b || "");
  if (sa.length !== sb.length || sa.length === 0) return false;
  var diff = 0;
  for (var i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function doGet() {
  var hasKey = Boolean(
    PropertiesService.getScriptProperties().getProperty("MAILER_KEY")
  );
  return jsonOut_({
    ok: true,
    service: "ELM QA Mailer",
    configured: hasKey,
    remainingQuota: MailApp.getRemainingDailyQuota(),
  });
}

function doPost(e) {
  try {
    var secret = PropertiesService.getScriptProperties().getProperty("MAILER_KEY");
    if (!secret) {
      return jsonOut_({
        ok: false,
        error: "MAILER_KEY Script Property is not set in this Apps Script project.",
      });
    }

    var raw = e && e.postData && e.postData.contents ? String(e.postData.contents) : "";
    if (!raw) {
      return jsonOut_({ ok: false, error: "Empty request body." });
    }

    var body;
    try {
      body = JSON.parse(raw);
    } catch (parseErr) {
      return jsonOut_({ ok: false, error: "Invalid JSON payload." });
    }

    var to = String(body.to || "").trim().toLowerCase();
    var subject = String(body.subject || "");
    var htmlBody = String(body.htmlBody || "");
    var textBody = String(body.textBody || "");
    var sentAt = String(body.sentAt || "");
    var sig = String(body.sig || "").trim().toLowerCase();

    if (!to || !subject || !sentAt || !sig) {
      return jsonOut_({ ok: false, error: "Missing required signed mail fields." });
    }

    var sentMs = Date.parse(sentAt);
    if (isNaN(sentMs) || Math.abs(Date.now() - sentMs) > MAX_SKEW_MS) {
      return jsonOut_({ ok: false, error: "Expired or invalid mail request timestamp." });
    }

    var canonical =
      sentAt +
      "|" +
      to +
      "|" +
      sha256Hex_(subject) +
      "|" +
      sha256Hex_(htmlBody) +
      "|" +
      sha256Hex_(textBody);

    var expectedSig = hmacSha256Hex_(secret, canonical);
    if (!constantTimeEqual_(sig, expectedSig)) {
      return jsonOut_({ ok: false, error: "Invalid mailer signature." });
    }

    var remaining = MailApp.getRemainingDailyQuota();
    if (remaining <= 0) {
      return jsonOut_({ ok: false, error: "Daily Gmail sending quota reached." });
    }

    MailApp.sendEmail({
      to: to,
      subject: subject,
      body: textBody || subject,
      htmlBody: htmlBody || undefined,
      name: "ELM International Schools · QA Department",
    });

    return jsonOut_({
      ok: true,
      remainingQuota: MailApp.getRemainingDailyQuota(),
    });
  } catch (err) {
    return jsonOut_({
      ok: false,
      error: err && err.message ? String(err.message) : "Apps Script mailer failure.",
    });
  }
}

/**
 * Run once manually from the Apps Script editor to grant Gmail permission and inspect quota.
 */
function authoriseMailer() {
  Logger.log("Remaining daily Gmail quota: " + MailApp.getRemainingDailyQuota());
  Logger.log(
    "MAILER_KEY configured: " +
      Boolean(PropertiesService.getScriptProperties().getProperty("MAILER_KEY"))
  );
}
