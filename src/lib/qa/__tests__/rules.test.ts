import assert from "node:assert/strict";
import test from "node:test";
import {
  clusterIssues,
  computeActionOverdue,
  computeWatchList,
  countWords,
  damerauEditDistance,
  formatVerNo,
  isSchoolDay,
  isValidLuhn12,
  lastWednesday,
  normalizeCampus,
  reportingUnit,
  scrubNamesForAi,
  weekStartFor,
} from "../rules.ts";
import { extractDocxText, isZipMagic } from "../../workplans/docx.ts";

test("school week starts Saturday, ends Wednesday, and treats Thu/Fri as weekend", () => {
  // 2026-12-12 is Saturday
  assert.equal(isSchoolDay("2026-12-12"), true);
  // 2026-12-10 is Thursday -> not school day
  assert.equal(isSchoolDay("2026-12-10"), false);
  // 2026-12-11 is Friday -> not school day
  assert.equal(isSchoolDay("2026-12-11"), false);

  assert.equal(weekStartFor("2026-12-12"), "2026-12-12");
  assert.equal(weekStartFor("2026-12-16"), "2026-12-12");
  assert.equal(lastWednesday("2026-12-12"), "2026-12-09");
});

test("normalizeCampus and reportingUnit handle aliases and New Hargeisa sub-units", () => {
  assert.equal(
    normalizeCampus("Badacas Secondary", "Boys Section"),
    "Badacas Secondary Boys Section"
  );
  assert.equal(
    reportingUnit("New Hargeisa", "Upper Primary"),
    "New Hargeisa – Upper Primary"
  );
  assert.equal(
    reportingUnit("New Hargeisa Campus", "KG"),
    "New Hargeisa – KG & Lower Primary"
  );
});

test("computeWatchList flags teachers below 65% across 3 consecutive weeks", () => {
  const rows = computeWatchList([
    { teacherName: "DEMO TEST Teacher A", observedDate: "2026-11-14", percentage: 60 },
    { teacherName: "DEMO TEST Teacher A", observedDate: "2026-11-21", percentage: 58 },
    { teacherName: "DEMO TEST Teacher A", observedDate: "2026-11-28", percentage: 62 },
    { teacherName: "DEMO TEST Teacher B", observedDate: "2026-11-14", percentage: 60 },
    { teacherName: "DEMO TEST Teacher B", observedDate: "2026-11-21", percentage: 72 },
    { teacherName: "DEMO TEST Teacher B", observedDate: "2026-11-28", percentage: 61 },
  ]);

  const a = rows.find((r) => r.teacherName === "DEMO TEST Teacher A");
  const b = rows.find((r) => r.teacherName === "DEMO TEST Teacher B");
  assert.equal(a?.onWatchList, true);
  assert.equal(b?.onWatchList, false);
});

test("computeActionOverdue and countWords match QA thresholds", () => {
  const overdue = computeActionOverdue(
    { status: "Open", createdAt: "2026-11-01", dueDate: null },
    "2026-12-12",
    14
  );
  assert.equal(overdue.overdue, true);
  assert.equal(overdue.ageDays, 41);

  const closed = computeActionOverdue(
    { status: "Closed", createdAt: "2026-11-01", closedOn: "2026-11-10" },
    "2026-12-12",
    14
  );
  assert.equal(closed.overdue, false);
  assert.equal(closed.ageDays, 9);

  assert.equal(countWords("Verified lesson plan follow-up across classes with rubric evidence attached."), 10);
});

test("Luhn-12 check digit, edit distance, clustering, and AI name scrubbing match legacy rules", () => {
  // Valid 12-digit Luhn (starts non-zero, check digit satisfies mod 10 = 0)
  // 100000000008: positions reversed sum -> verify cleanly
  assert.equal(isValidLuhn12("100000000008"), true);
  assert.equal(isValidLuhn12("100000000007"), false);
  assert.equal(isValidLuhn12("000000000000"), false);
  assert.equal(formatVerNo("100000000008"), "1000-0000-0008");

  assert.equal(damerauEditDistance("abdi", "adbi"), 1);
  assert.equal(damerauEditDistance("english", "english"), 0);

  const clusters = clusterIssues([
    { text: "Late buses arrived after assembly", period: "2026-11-14" },
    { text: "Late buses arrived after morning assembly", period: "2026-11-21" },
    { text: "Science lab ventilation check", period: "2026-11-21" },
  ]);
  assert.equal(clusters.length, 2);
  assert.equal(clusters[0].count, 2);

  const scrubbed = scrubNamesForAi(
    "Observed DEMO TEST Teacher and emailed test@example.org",
    ["DEMO TEST Teacher"]
  );
  assert.equal(scrubbed.includes("DEMO TEST"), false);
  assert.equal(scrubbed.includes("[email]"), true);
});

test("extractDocxText validates ZIP magic and extracts word/document.xml text", async () => {
  assert.equal(isZipMagic(new Uint8Array([0x25, 0x50, 0x44, 0x46])), false); // %PDF

  // Build minimal valid stored ZIP containing word/document.xml
  const enc = new TextEncoder();
  const name = enc.encode("word/document.xml");
  const xml = enc.encode(
    "<w:document><w:body><w:p><w:r><w:t>DEMO TEST Workplan</w:t></w:r></w:p><w:p><w:r><w:t>Main Office</w:t></w:r></w:p></w:body></w:document>"
  );
  const lh = new Uint8Array(30 + name.length + xml.length);
  const lhv = new DataView(lh.buffer);
  lhv.setUint32(0, 0x04034b50, true);
  lhv.setUint16(4, 20, true);
  lhv.setUint32(18, xml.length, true);
  lhv.setUint32(22, xml.length, true);
  lhv.setUint16(26, name.length, true);
  lh.set(name, 30);
  lh.set(xml, 30 + name.length);

  const cd = new Uint8Array(46 + name.length);
  const cdv = new DataView(cd.buffer);
  cdv.setUint32(0, 0x02014b50, true);
  cdv.setUint16(4, 20, true);
  cdv.setUint16(6, 20, true);
  cdv.setUint32(20, xml.length, true);
  cdv.setUint32(24, xml.length, true);
  cdv.setUint16(28, name.length, true);
  cdv.setUint32(42, 0, true);
  cd.set(name, 46);

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, cd.length, true);
  ev.setUint32(16, lh.length, true);

  const zip = new Uint8Array(lh.length + cd.length + eocd.length);
  zip.set(lh, 0);
  zip.set(cd, lh.length);
  zip.set(eocd, lh.length + cd.length);

  assert.equal(isZipMagic(zip), true);
  const res = await extractDocxText(zip);
  assert.equal(res.ok, true);
  assert.equal(res.text, "DEMO TEST Workplan\nMain Office");
});
