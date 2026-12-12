import assert from "node:assert/strict";
import test from "node:test";
import {
  isLikelyDataRowNotHeader,
  isNonObsDailyRow,
  normalizeIsoDate,
  normalizeMonthKey,
  normalizePersonKey,
  parseFloatOrNull,
  parseIntOrNull,
} from "../normalize.ts";

test("normalizeIsoDate handles ISO, dd/MM/yyyy, and Excel/Sheets serials", () => {
  assert.equal(normalizeIsoDate("2026-12-10T07:30:00Z"), "2026-12-10");
  assert.equal(normalizeIsoDate("10/12/2026"), "2026-12-10");
  assert.equal(normalizeIsoDate("5/9/2026"), "2026-09-05");
  assert.equal(normalizeIsoDate("46001"), "2025-12-10");
  assert.equal(normalizeIsoDate(""), null);
});

test("normalizeMonthKey and numeric parsers handle blanks and percent signs", () => {
  assert.equal(normalizeMonthKey("2026-11"), "2026-11");
  assert.equal(normalizeMonthKey("15/11/2026"), "2026-11");
  assert.equal(parseFloatOrNull("85.4%"), 85.4);
  assert.equal(parseFloatOrNull(""), null);
  assert.equal(parseIntOrNull("1,240"), 1240);
  assert.equal(normalizePersonKey("  DEMO TEST   Teacher  "), "demo test teacher");
});

test("isNonObsDailyRow distinguishes non-observation campus reports from regular visits", () => {
  const nonObs = Array(41).fill("");
  nonObs[23] = "DEMO TEST conducted exam walkthrough";
  assert.equal(isNonObsDailyRow(nonObs), true);

  const regular = Array(41).fill("");
  regular[14] = "Good";
  regular[23] = "DEMO TEST regular visit";
  assert.equal(isNonObsDailyRow(regular), false);
});

test("isLikelyDataRowNotHeader identifies headerless tabs like Daily", () => {
  assert.equal(isLikelyDataRowNotHeader(["Timestamp", "Officer", "Section"]), false);
  assert.equal(isLikelyDataRowNotHeader(["2026-10-24 14:04:35", "DEMO TEST Officer"]), true);
  assert.equal(isLikelyDataRowNotHeader(["col1", "demo.test@example.org"]), true);
});
