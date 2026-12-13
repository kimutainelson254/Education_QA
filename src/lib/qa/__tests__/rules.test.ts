import assert from "node:assert/strict";
import test from "node:test";
import {
  computeActionOverdue,
  computeWatchList,
  countWords,
  isSchoolDay,
  lastWednesday,
  normalizeCampus,
  reportingUnit,
  weekStartFor,
} from "../rules.ts";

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
