/**
 * Phase 8 Automated End-to-End & Accessibility (Axe-core) Verification Suite
 * Targets staging by default (set BASE_URL to override). Never commits or prints PII.
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const BASE_URL = (
  process.env.BASE_URL || "https://quaso-dashboard-staging.kimutainelson254.workers.dev"
).replace(/\/$/, "");

async function checkEndpoint(path, init = {}, expectedStatus = [200]) {
  const start = performance.now();
  const res = await fetch(`${BASE_URL}${path}`, { redirect: "manual", ...init });
  const elapsedMs = Math.round(performance.now() - start);
  assert.ok(
    expectedStatus.includes(res.status),
    `${init.method || "GET"} ${path} returned ${res.status}, expected ${expectedStatus.join("|")}`
  );
  return { res, elapsedMs };
}

async function main() {
  console.log(`Running Phase 8 E2E & Accessibility checks against ${BASE_URL}...`);

  // 1. Auth & Role Gate Checks across protected endpoints
  const protectedApis = [
    "/api/department/status",
    "/api/tools/backup",
    "/api/notifications",
    "/api/people",
    "/api/people/teachers",
    "/api/people/observers",
    "/api/actions",
    "/api/exports?type=observations",
    "/api/v1/dashboard-payload",
    "/api/v1/em-report-payload",
  ];
  for (const api of protectedApis) {
    await checkEndpoint(api, {}, [401]);
  }
  console.log(`✔ All ${protectedApis.length} protected API routes returned 401 when unauthenticated.`);

  const protectedPages = [
    "/observations",
    "/reports/daily",
    "/reports/weekly",
    "/reports/monthly",
    "/actions",
    "/notifications",
    "/people/teachers",
    "/people/observers",
    "/department/status",
    "/tools/sync",
    "/tools/verify",
  ];
  for (const p of protectedPages) {
    await checkEndpoint(p, {}, [307]);
  }
  console.log(`✔ All ${protectedPages.length} protected pages redirected (307) when unauthenticated.`);

  // 2. Origin Check (Cross-origin POST/PATCH must return 403)
  await checkEndpoint(
    "/api/tools/backup",
    { method: "POST", headers: { Origin: "https://evil.example.net" } },
    [403]
  );
  console.log("✔ Cross-origin API mutation rejected with HTTP 403.");

  // 2b. PWA Manifest, Icons, Service Worker & Offline Page checks
  const { res: mfRes } = await checkEndpoint("/manifest.webmanifest", {}, [200]);
  const mf = await mfRes.json();
  assert.equal(mf.name, "ELM QA Dashboard");
  assert.equal(mf.short_name, "ELM QA");
  assert.equal(mf.theme_color, "#1B1361");
  assert.equal(mf.display, "standalone");
  await checkEndpoint("/sw.js", {}, [200]);
  await checkEndpoint("/offline", {}, [200]);
  await checkEndpoint("/icons/icon-192.png", {}, [200]);
  await checkEndpoint("/icons/icon-512.png", {}, [200]);
  await checkEndpoint("/icons/icon-maskable-512.png", {}, [200]);
  await checkEndpoint("/api/notifications/push", {}, [401]);
  console.log("✔ PWA manifest, service worker, offline page, icons, and Push auth gate verified.");

  // 3. Google OIDC Authorization PKCE Redirect Check
  const { res: oauthRes } = await checkEndpoint("/api/auth/google", {}, [307]);
  const loc = oauthRes.headers.get("location") || "";
  assert.ok(loc.startsWith("https://accounts.google.com/"), `Unexpected OAuth location: ${loc}`);
  assert.ok(loc.includes("code_challenge="), "OAuth redirect missing PKCE code_challenge");
  assert.ok(loc.includes("state="), "OAuth redirect missing state parameter");
  console.log("✔ Google OIDC + PKCE authorization redirect verified.");

  // 4. Headless Chrome E2E & WCAG 2.2 AA Accessibility Audit (AxeBuilder)
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();

    const consoleErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const t0 = performance.now();
    const response = await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    const ttfbMs = Math.round(performance.now() - t0);
    assert.equal(response?.status(), 200, "Sign-in shell must return HTTP 200");

    // Verify Sign-in page copy & controls
    const heading = await page.locator("h2").textContent();
    assert.ok(heading?.includes("Sign in to QUASO"), `Unexpected heading: ${heading}`);
    const googleBtn = page.locator('a[href="/api/auth/google"]');
    await googleBtn.waitFor({ state: "visible" });

    // Run automated WCAG 2.0 / 2.2 AA scan via axe-core
    const a11yResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();

    const seriousOrCritical = a11yResults.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical"
    );
    assert.equal(
      seriousOrCritical.length,
      0,
      `Found ${seriousOrCritical.length} serious/critical accessibility violations: ${JSON.stringify(
        seriousOrCritical.map((v) => v.id)
      )}`
    );
    assert.equal(consoleErrors.length, 0, `Console errors found: ${consoleErrors.join("; ")}`);

    console.log(
      `✔ Sign-in page DOM loaded in ${ttfbMs}ms with 0 serious/critical WCAG violations and 0 console errors.`
    );
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("Phase 8 verification failed:", err);
  process.exit(1);
});
