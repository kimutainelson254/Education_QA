import assert from "node:assert/strict";
import test from "node:test";
import {
  campusMatchesScope,
  clusterIssues,
  computeActionOverdue,
  computeAdjustedTargets,
  computeWatchList,
  countActiveSchoolDaysInMonth,
  countWords,
  dailyDeadlineIso,
  damerauEditDistance,
  evaluateSchoolClosureStatus,
  evaluateTeacherReviewStatus,
  formatVerNo,
  getSectionHolidayBreakdown,
  inferTeachingTrackFromObservation,
  isSchoolDay,
  isValidLuhn12,
  isWithinSemesterCalendar,
  lastWednesday,
  monthlyDeadlineIso,
  normalizeCampus,
  reportingUnit,
  requiredTrackForUser,
  resolveHistoricalObserverSection,
  resolveObservedTeacherTrack,
  scrubNamesForAi,
  sectionsForCampusScope,
  weekStartFor,
  weeklyDeadlineIso,
} from "../rules.ts";
import {
  detectWorkplanFileType,
  extractDocxText,
  isZipMagic,
} from "../../workplans/docx.ts";
import {
  formatDateDMY,
  formatDateTimeDMY,
  formatPeriodTextDMY,
} from "../date-format.ts";
import {
  buildAcademicTermCatalog,
  resolveAcademicLabelForDate,
  resolveAcademicYears,
  resolveTermSelection,
} from "../terms.ts";
import { buildEmailDispatches, evaluateDueReminders } from "../../notifications/rules.ts";
import { DEFAULT_REMINDERS } from "../../settings/defaults.ts";
import { isSafeMutationRequest } from "../../security/origin.ts";
import {
  APP_B_RUBRICS,
  generateVerificationDigits12,
  getRotationalElmCode,
  rubricTypeForSection,
  validateTwoPartTeacherName,
} from "../app-b-rubrics.ts";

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

test("Phase 6 reminder rules respect holidays/weekends, prioritise under quota, and group digests", () => {
  // 2026-12-11 is Friday (weekend) -> 0 candidates unless forced
  const weekendRes = evaluateDueReminders({
    now: new Date("2026-12-11T12:00:00Z"),
    reminders: DEFAULT_REMINDERS,
    actionOverdueDays: 14,
    users: [
      { id: "u1", email: "demo.quaso@example.org", name: "DEMO TEST Officer", role: "QUASO", status: "Active" },
    ],
    dailyTodayEmails: new Set(),
    weeklyPeriodKeys: new Set(),
    monthlyPeriodKeys: new Set(),
    nextWeekWorkplanEmails: new Set(),
    openActions: [],
    pendingInvites: [],
  });
  assert.equal(weekendRes.candidates.length, 0);
  assert.ok(weekendRes.skippedReason);

  // 2026-12-12 is Saturday 17:05 UTC = 20:05 EAT (30-min daily reminder window before 20:30 EAT)
  const satRes = evaluateDueReminders({
    now: new Date("2026-12-12T17:05:00Z"),
    reminders: DEFAULT_REMINDERS,
    actionOverdueDays: 14,
    users: [
      { id: "u1", email: "demo.quaso@example.org", name: "DEMO TEST Officer", role: "QUASO", status: "Active" },
      { id: "u2", email: "demo.hod@example.org", name: "DEMO TEST HOD", role: "HOD", status: "Active" },
      { id: "u3", email: "demo.analyst@example.org", name: "DEMO TEST Analyst", role: "Data Analyst", status: "Active" },
      { id: "u4", email: "demo.em@example.org", name: "DEMO TEST EM", role: "Education Manager", status: "Active" },
    ],
    dailyTodayEmails: new Set(),
    weeklyPeriodKeys: new Set(),
    monthlyPeriodKeys: new Set(),
    nextWeekWorkplanEmails: new Set(),
    openActions: [
      {
        id: "ACT-DEMO-1",
        ownerName: "DEMO TEST Officer",
        ownerEmail: "demo.quaso@example.org",
        campus: "DEMO TEST KG",
        issueTitle: "Repair fence gate",
        issue: "Repair fence gate",
        createdAt: "2026-11-20",
        dueDate: null,
        status: "Open",
        closedOn: null,
        escalated: "No",
      },
    ],
    pendingInvites: [],
  });
  const daily30m = satRes.candidates.find((c) => c.type === "daily_missing");
  assert.ok(daily30m);
  assert.ok(daily30m.title.includes("30 minutes (8:30 PM EAT)"));
  assert.equal(satRes.candidates.some((c) => c.recipientEmail === "demo.analyst@example.org" && c.type === "daily_missing"), false);
  assert.equal(satRes.candidates.some((c) => c.recipientEmail === "demo.em@example.org"), false);
  assert.ok(satRes.candidates.some((c) => c.type === "action_overdue"));
  assert.ok(satRes.candidates.some((c) => c.type === "hod_late_digest"));

  // Weekly 30-min reminder on Thursday at 13:05 EAT (10:05 UTC)
  const thuWeekly = evaluateDueReminders({
    now: new Date("2026-12-10T10:05:00Z"),
    reminders: DEFAULT_REMINDERS,
    actionOverdueDays: 14,
    users: [
      { id: "u1", email: "demo.quaso@example.org", name: "DEMO TEST Officer", role: "QUASO", status: "Active" },
      { id: "u3", email: "demo.analyst@example.org", name: "DEMO TEST Analyst", role: "Data Analyst", status: "Active" },
    ],
    dailyTodayEmails: new Set(),
    weeklyPeriodKeys: new Set(),
    monthlyPeriodKeys: new Set(),
    nextWeekWorkplanEmails: new Set(),
    openActions: [],
    pendingInvites: [],
  });
  assert.ok(
    thuWeekly.candidates.some(
      (c) => c.type === "weekly_due" && c.title.includes("30 minutes (1:30 PM EAT)")
    )
  );
  assert.ok(
    thuWeekly.candidates.some(
      (c) => c.recipientEmail === "demo.analyst@example.org" && c.type === "weekly_due" && c.link === "/department/analyst"
    )
  );

  // Outside configured semester dates -> zero reminders even on a school Wednesday
  const outsideSemester = evaluateDueReminders({
    now: new Date("2026-12-09T10:05:00Z"),
    calendar: {
      term1Start: "2026-09-01",
      term1End: "2026-12-05",
      term2Start: "2027-01-10",
      term2End: "2027-04-30",
      holidays: [],
      holidayRanges: [],
    },
    reminders: DEFAULT_REMINDERS,
    actionOverdueDays: 14,
    users: [
      { id: "u1", email: "demo.quaso@example.org", name: "DEMO TEST Officer", role: "QUASO", status: "Active" },
    ],
    dailyTodayEmails: new Set(),
    weeklyPeriodKeys: new Set(),
    monthlyPeriodKeys: new Set(),
    nextWeekWorkplanEmails: new Set(),
    openActions: [],
    pendingInvites: [],
  });
  assert.equal(outsideSemester.candidates.length, 0);
  assert.ok(outsideSemester.skippedReason?.includes("outside configured semester"));

  // Multi-day holiday break range (e.g. 10-day Ramadhan break) -> zero reminders
  const ramadhanBreak = evaluateDueReminders({
    now: new Date("2027-03-15T10:05:00Z"),
    calendar: {
      term2Start: "2027-01-10",
      term2End: "2027-04-30",
      holidays: [],
      holidayRanges: [{ label: "Ramadhan Break", start: "2027-03-10", end: "2027-03-19" }],
    },
    reminders: DEFAULT_REMINDERS,
    actionOverdueDays: 14,
    users: [
      { id: "u1", email: "demo.quaso@example.org", name: "DEMO TEST Officer", role: "QUASO", status: "Active" },
    ],
    dailyTodayEmails: new Set(),
    weeklyPeriodKeys: new Set(),
    monthlyPeriodKeys: new Set(),
    nextWeekWorkplanEmails: new Set(),
    openActions: [],
    pendingInvites: [],
  });
  assert.equal(ramadhanBreak.candidates.length, 0);
  assert.ok(ramadhanBreak.skippedReason?.includes("holiday"));

  // Monthly 30-min reminder on 1st of month at 13:35 EAT (10:35 UTC)
  const firstMonthly = evaluateDueReminders({
    now: new Date("2027-01-01T10:35:00Z"),
    reminders: DEFAULT_REMINDERS,
    actionOverdueDays: 14,
    users: [
      { id: "u1", email: "demo.quaso@example.org", name: "DEMO TEST Officer", role: "QUASO", status: "Active" },
    ],
    dailyTodayEmails: new Set(),
    weeklyPeriodKeys: new Set(["demo.quaso@example.org:2026-12-26"]),
    monthlyPeriodKeys: new Set(),
    nextWeekWorkplanEmails: new Set(),
    openActions: [],
    pendingInvites: [],
  });
  assert.ok(
    firstMonthly.candidates.some(
      (c) => c.type === "monthly_due" && c.title.includes("30 minutes (2:00 PM EAT)")
    )
  );

  assert.equal(dailyDeadlineIso("2026-12-13"), "2026-12-13T20:30:00+03:00");
  assert.equal(weeklyDeadlineIso("2026-12-09"), "2026-12-10T13:30:00+03:00");
  assert.equal(monthlyDeadlineIso("2026-12"), "2027-01-01T14:00:00+03:00");

  // Quota check: limit 1 email left -> Priority 1 recipient sent, Priority 3 skipped for quota
  const dispatches = buildEmailDispatches({
    items: [
      {
        recipientEmail: "demo.low@example.org",
        recipientName: "Low",
        title: "Workplan missing",
        body: "Fill next week",
        link: "/workplans",
        priority: 3,
        type: "workplan_missing",
        digestOnly: false,
      },
      {
        recipientEmail: "demo.hod@example.org",
        recipientName: "HOD",
        title: "Escalated action",
        body: "Urgent",
        link: "/actions",
        priority: 1,
        type: "action_escalated",
        digestOnly: false,
      },
      {
        recipientEmail: "demo.hod@example.org",
        recipientName: "HOD",
        title: "Team alert",
        body: "Late",
        link: "/department/tracker",
        priority: 1,
        type: "hod_late_digest",
        digestOnly: false,
      },
    ],
    alreadySentToday: 89,
    dailyLimit: 90,
    baseUrl: "https://example.org",
  });
  assert.equal(dispatches.length, 2); // HOD items bundled into 1 digest!
  assert.equal(dispatches[0].recipientEmail, "demo.hod@example.org");
  assert.equal(dispatches[0].skipReason, undefined);
  assert.ok(dispatches[0].subject.includes("Daily Digest (2 items)"));
  assert.equal(dispatches[1].skipReason, "quota");
});

test("Phase 7 same-origin guard protects browser /api/* mutations while allowing /api/v1/* API-key callers", () => {
  const base = "https://quaso-dashboard-staging.kimutainelson254.workers.dev/api/actions";
  assert.equal(
    isSafeMutationRequest({
      method: "GET",
      pathname: "/api/actions",
      originHeader: null,
      refererHeader: null,
      requestUrl: base,
    }).ok,
    true
  );
  assert.equal(
    isSafeMutationRequest({
      method: "PATCH",
      pathname: "/api/actions",
      originHeader: "https://quaso-dashboard-staging.kimutainelson254.workers.dev",
      refererHeader: null,
      requestUrl: base,
    }).ok,
    true
  );
  assert.equal(
    isSafeMutationRequest({
      method: "PATCH",
      pathname: "/api/actions",
      originHeader: "https://evil.example.net",
      refererHeader: null,
      requestUrl: base,
    }).ok,
    false
  );
  assert.equal(
    isSafeMutationRequest({
      method: "POST",
      pathname: "/api/actions",
      originHeader: null,
      refererHeader: null,
      requestUrl: base,
    }).ok,
    false
  );
  assert.equal(
    isSafeMutationRequest({
      method: "POST",
      pathname: "/api/v1/dashboard-payload",
      originHeader: null,
      refererHeader: null,
      requestUrl: "https://quaso-dashboard-staging.kimutainelson254.workers.dev/api/v1/dashboard-payload",
    }).ok,
    true
  );
});

test("DD/MM/YYYY date formatting and multi-format workplan file detection work accurately", () => {
  assert.equal(formatDateDMY("2026-12-13"), "13/12/2026");
  assert.equal(formatDateDMY("2026-01-05T14:22:00Z"), "05/01/2026");
  assert.equal(formatDateDMY("13/12/2026"), "13/12/2026");
  assert.equal(formatDateDMY(null), "—");
  assert.equal(formatDateTimeDMY("2026-12-13T06:30:00Z"), "13/12/2026, 09:30 EAT");
  assert.equal(
    formatPeriodTextDMY("2026-12-12 to 2026-12-16"),
    "12/12/2026 to 16/12/2026"
  );

  const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  const webpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
  const zipBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
  const badBytes = new Uint8Array([0x00, 0x01, 0x02, 0x03]);

  assert.equal(detectWorkplanFileType(pdfBytes)?.mime, "application/pdf");
  assert.equal(detectWorkplanFileType(pngBytes)?.mime, "image/png");
  assert.equal(detectWorkplanFileType(jpgBytes)?.mime, "image/jpeg");
  assert.equal(detectWorkplanFileType(webpBytes)?.mime, "image/webp");
  assert.equal(detectWorkplanFileType(zipBytes)?.kind, "docx");
  assert.equal(detectWorkplanFileType(badBytes), null);
});

test("App B rubrics, Luhn-12 generator, and rotational ELM codes match App_B_Observations", () => {
  assert.equal(rubricTypeForSection("KG"), "KG");
  assert.equal(rubricTypeForSection("Grade 1 (Lower Primary)"), "Lower");
  assert.equal(rubricTypeForSection("Upper Primary"), "Upper");
  assert.equal(rubricTypeForSection("Secondary"), "Secondary");

  for (const key of ["KG", "Lower", "Upper", "Secondary"] as const) {
    assert.equal(APP_B_RUBRICS[key].length, 6);
    for (const dom of APP_B_RUBRICS[key]) {
      assert.ok(dom.indicators.length >= 2);
      for (const ind of dom.indicators) {
        assert.ok(ind.scores[0] && ind.scores[1] && ind.scores[2] && ind.scores[3]);
      }
    }
  }

  assert.match(getRotationalElmCode("2026-12-16"), /^ELM-\d{3}$/);

  const existing = new Set<string>();
  for (let i = 0; i < 10; i++) {
    const digits = generateVerificationDigits12(existing);
    assert.equal(digits.length, 12);
    assert.equal(isValidLuhn12(digits), true);
    assert.match(formatVerNo(digits), /^\d{4}-\d{4}-\d{4}$/);
    existing.add(digits);
  }

  assert.equal(validateTwoPartTeacherName("Maria").valid, false);
  assert.equal(validateTwoPartTeacherName("Tr. Maria").valid, false);
  assert.equal(validateTwoPartTeacherName("Tr Maria").valid, false);
  assert.equal(validateTwoPartTeacherName("Teacher Maria").valid, false);
  assert.equal(validateTwoPartTeacherName("Tr. Maria Hassan").valid, false);
  assert.equal(validateTwoPartTeacherName("Tr. Maria Hassan").strippedName, "Maria Hassan");
  assert.equal(validateTwoPartTeacherName("Maria Hassan").valid, true);
});

test("Holiday-adjusted weekly targets, campus scoping, and 5-week teacher review cadence", () => {
  // Week 2026-12-12 (Sat) .. 2026-12-16 (Wed): full 5 school days
  const fullHt = computeAdjustedTargets({
    dailyTarget: 1,
    todayIso: "2026-12-14",
    calendar: { holidays: [], holidayRanges: [] },
  });
  assert.equal(fullHt.schoolDaysInWeek, 5);
  assert.equal(fullHt.holidaysInWeek, 0);
  assert.equal(fullHt.dailyTargetToday, 1);
  assert.equal(fullHt.weeklyTarget, 5);

  // Two holidays inside the same week -> Headteacher drops 5 -> 3; QUASO 3/day drops 15 -> 9; 2/day drops 10 -> 6
  const twoHolidayCal = {
    holidays: ["2026-12-14", "2026-12-15"],
    holidayRanges: [],
  };
  const htHoliday = computeAdjustedTargets({
    dailyTarget: 1,
    todayIso: "2026-12-14",
    calendar: twoHolidayCal,
  });
  assert.equal(htHoliday.schoolDaysInWeek, 3);
  assert.equal(htHoliday.holidaysInWeek, 2);
  assert.equal(htHoliday.isSchoolDayToday, false);
  assert.equal(htHoliday.dailyTargetToday, 0);
  assert.equal(htHoliday.weeklyTarget, 3);

  const quaso15 = computeAdjustedTargets({
    dailyTarget: 3,
    todayIso: "2026-12-16",
    calendar: twoHolidayCal,
  });
  assert.equal(quaso15.dailyTargetToday, 3);
  assert.equal(quaso15.weeklyTarget, 9);

  const quaso10 = computeAdjustedTargets({
    dailyTarget: 2,
    todayIso: "2026-12-16",
    calendar: twoHolidayCal,
  });
  assert.equal(quaso10.weeklyTarget, 6);

  // Holiday range break
  const breakWeek = computeAdjustedTargets({
    dailyTarget: 1,
    todayIso: "2027-03-14",
    calendar: {
      holidays: [],
      holidayRanges: [{ label: "Ramadhan Break", start: "2027-03-13", end: "2027-03-17" }],
    },
  });
  assert.equal(breakWeek.schoolDaysInWeek, 0);
  assert.equal(breakWeek.weeklyTarget, 0);

  // Campus scoping matching
  assert.equal(campusMatchesScope("Sacadadiin", "Lower Primary", "Sacadadiin Campus"), true);
  assert.equal(campusMatchesScope("New Hargeisa", "Upper Primary", "New Hargeisa Campus"), true);
  assert.equal(campusMatchesScope("Main KG", "KG", "200 Street"), false);
  assert.equal(campusMatchesScope("Main KG", "KG", ""), false);
  assert.equal(campusMatchesScope("Main KG", "KG", "All"), false);

  // 5-week (35-day) teacher review cycle
  const firstLogin = evaluateTeacherReviewStatus(null, "2026-12-16");
  assert.equal(firstLogin.neverReviewed, true);
  assert.equal(firstLogin.due, true);

  const recentReview = evaluateTeacherReviewStatus("2026-12-06T09:00:00Z", "2026-12-16");
  assert.equal(recentReview.neverReviewed, false);
  assert.equal(recentReview.due, false);
  assert.equal(recentReview.daysSinceReview, 10);
  assert.equal(recentReview.daysUntilNextReview, 25);
  assert.equal(recentReview.nextDueDateIso, "2027-01-10");

  const dueFiveWeeks = evaluateTeacherReviewStatus("2026-11-11T09:00:00Z", "2026-12-16");
  assert.equal(dueFiveWeeks.due, true);
  assert.equal(dueFiveWeeks.daysSinceReview, 35);
});

test("Teaching track classification from past observations and observer role scoping", () => {
  assert.equal(
    inferTeachingTrackFromObservation({ subject: "Arabic Language" }),
    "Arabic"
  );
  assert.equal(
    inferTeachingTrackFromObservation({ subject: "Quran", lessonTitle: "Surah Al-Mulk" }),
    "Arabic"
  );
  assert.equal(
    inferTeachingTrackFromObservation({ subject: "Tafsir" }),
    "Arabic"
  );
  assert.equal(
    inferTeachingTrackFromObservation({ subject: "Somali Language" }),
    "Somali"
  );
  assert.equal(
    inferTeachingTrackFromObservation({ subject: "Mathematics", observerTitle: "Headteacher" }),
    "English"
  );

  const observerSections = new Map<string, string>([
    ["hassan opio", "Arabic"],
    ["mahdi mohamoud said", "Somali"],
    ["english officer", "English"],
  ]);
  const resolvedArabic = resolveObservedTeacherTrack(
    [
      { subject: "Quran", observerName: "Hassan Opio", observedDate: "2026-12-10" },
      { subject: "Tafsir", observerName: "Hassan Opio", observedDate: "2026-12-14" },
    ],
    observerSections
  );
  assert.equal(resolvedArabic.track, "Arabic");
  assert.deepEqual(resolvedArabic.subjectsSample, ["Quran", "Tafsir"]);

  assert.equal(requiredTrackForUser({ role: "Headteacher" }), "English");
  assert.equal(requiredTrackForUser({ role: "Principal" }), "English");
  assert.equal(requiredTrackForUser({ role: "QUASO", section: "English" }), "English");
  assert.equal(requiredTrackForUser({ role: "QUASO", section: "Arabic" }), "Arabic");
  assert.equal(requiredTrackForUser({ role: "QUASO", section: "Somali" }), "Somali");
  assert.equal(requiredTrackForUser({ role: "HOD", section: "Department" }), null);
  assert.equal(requiredTrackForUser({ role: "Education Manager" }), null);
});

test("Historical observer classification and school closure status evaluation", () => {
  assert.equal(resolveHistoricalObserverSection("Hassan Opio", "QA"), "Arabic");
  assert.equal(resolveHistoricalObserverSection("hassan opio", ""), "Arabic");
  assert.equal(resolveHistoricalObserverSection("Unknown Person", "Somali QUASO"), "Somali");

  const cal = {
    term1Start: "2026-09-05",
    term1End: "2026-12-16",
    term2Start: "2027-01-02",
    term2End: "2027-05-20",
    holidays: ["2026-10-14"],
    holidayRanges: [
      { label: "Ramadhan Break", start: "2027-03-20", end: "2027-03-31" },
    ],
  };

  // Active school day
  const active = evaluateSchoolClosureStatus({ dateIso: "2026-12-15", calendar: cal });
  assert.equal(active.isClosed, false);

  // Between semesters (Dec 19 -> reopens Jan 2, 2027 which is a Saturday)
  const breakSem = evaluateSchoolClosureStatus({ dateIso: "2026-12-19", calendar: cal });
  assert.equal(breakSem.isClosed, true);
  assert.equal(breakSem.kind, "outside_semester");
  assert.equal(breakSem.reopensOn, "2027-01-02");

  // Multi-day holiday range
  const ramadhan = evaluateSchoolClosureStatus({ dateIso: "2027-03-24", calendar: cal });
  assert.equal(ramadhan.isClosed, true);
  assert.equal(ramadhan.kind, "holiday");
  assert.equal(ramadhan.label, "Ramadhan Break");
  assert.equal(ramadhan.reopensOn, "2027-04-03"); // Thu Apr 1 & Fri Apr 2 are weekend -> Sat Apr 3

  // Closed workplan month activity
  const closedAct = evaluateSchoolClosureStatus({
    dateIso: "2026-11-10",
    calendar: cal,
    closedActivities: [
      { startDate: "2026-11-08", endDate: "2026-11-11", activityType: "closed", label: "Mid-term Break" },
    ],
  });
  assert.equal(closedAct.isClosed, true);
  assert.equal(closedAct.label, "Mid-term Break");

  // Month school-day count skips weekends + holidays
  assert.equal(
    countActiveSchoolDaysInMonth("2026-12", {
      ...cal,
      term1Start: "2026-12-01",
      term1End: "2026-12-31",
      holidayRanges: [{ label: "Dec Break", start: "2026-12-01", end: "2026-12-31" }],
    }),
    0
  );
});

test("Section-specific holiday breaks apply selectively while opening/closing apply to all", () => {
  const secCal = {
    term1Start: "2026-09-05",
    term1End: "2026-12-16",
    term2Start: "2027-01-02",
    term2End: "2027-05-20",
    holidays: [],
    holidayRanges: [
      {
        label: "KG & Lower Early Break",
        start: "2026-12-12",
        end: "2026-12-16",
        sections: ["KG", "Lower Primary"],
      },
    ],
  };

  // Whole school (QUASO) sees partial break (Upper & Secondary remain open)
  const quasoStatus = evaluateSchoolClosureStatus({
    dateIso: "2026-12-14",
    calendar: secCal,
  });
  assert.equal(quasoStatus.isClosed, false);
  assert.equal(quasoStatus.isPartial, true);
  assert.deepEqual(quasoStatus.closedSections, ["Kindergarten", "Lower Primary"]);
  assert.deepEqual(quasoStatus.openSections, ["Upper Primary", "Secondary"]);

  // Main KG (KG only) is fully closed
  const mainKgSecs = sectionsForCampusScope("Main KG");
  assert.deepEqual(mainKgSecs, ["KG"]);
  const mainKgStatus = evaluateSchoolClosureStatus({
    dateIso: "2026-12-14",
    calendar: secCal,
    targetSections: mainKgSecs,
  });
  assert.equal(mainKgStatus.isClosed, true);
  assert.equal(mainKgStatus.isPartial, false);
  assert.equal(isSchoolDay("2026-12-14", [], secCal, mainKgSecs), false);

  // Masalaha Secondary (Secondary only) stays open
  const secSecs = sectionsForCampusScope("Masalaha Secondary");
  assert.deepEqual(secSecs, ["Secondary"]);
  const secStatus = evaluateSchoolClosureStatus({
    dateIso: "2026-12-14",
    calendar: secCal,
    targetSections: secSecs,
  });
  assert.equal(secStatus.isClosed, false);
  assert.equal(secStatus.isPartial, false);
  assert.equal(isSchoolDay("2026-12-14", [], secCal, secSecs), true);

  // 200 Street (KG, Lower Primary, Upper Primary) stays open for Upper Primary with partial note
  const st200Secs = sectionsForCampusScope("200 Street");
  const st200Status = evaluateSchoolClosureStatus({
    dateIso: "2026-12-14",
    calendar: secCal,
    targetSections: st200Secs,
  });
  assert.equal(st200Status.isClosed, false);
  assert.equal(st200Status.isPartial, true);
  assert.deepEqual(st200Status.openSections, ["Upper Primary"]);

  // Breakdown confirms exact open/closed sections
  const bd = getSectionHolidayBreakdown("2026-12-14", secCal);
  assert.deepEqual(bd.closedSections, ["KG", "Lower Primary"]);
  assert.deepEqual(bd.openSections, ["Upper Primary", "Secondary"]);

  // Outside semester dates closes ALL sections including Secondary
  const closedSecOutside = evaluateSchoolClosureStatus({
    dateIso: "2026-12-19",
    calendar: secCal,
    targetSections: secSecs,
  });
  assert.equal(closedSecOutside.isClosed, true);
  assert.equal(closedSecOutside.kind, "outside_semester");
});

test("academic year and semester term catalog resolves active terms cleanly", () => {
  const legacyCal = {
    term1Start: "2026-08-01",
    term1End: "2026-12-15",
    term2Start: "2027-01-03",
    term2End: "2027-06-15",
    holidays: [],
    holidayRanges: [],
  };

  // Synthesizes 2026/2027 automatically from legacy term1/term2 fields
  const years = resolveAcademicYears(legacyCal);
  assert.equal(years.length, 1);
  assert.equal(years[0].label, "2026/2027");
  assert.equal(years[0].semesters.length, 2);

  // After Semester 1 ends (Dec 15), Dec 30 / Jan 1 transition automatically prepares Semester 2
  // so old Semester 1 Watch List flags do not carry into the upcoming term
  const decBreakCat = buildAcademicTermCatalog(legacyCal, "2026-12-30");
  assert.equal(decBreakCat.activeSemester?.semester.name, "Semester 2");
  const decResolved = resolveTermSelection(decBreakCat, "current");
  assert.equal(decResolved.from, "2027-01-03");
  assert.equal(decResolved.to, "2027-06-15");

  // Once 2027-01-03 arrives, switches automatically to Semester 2
  const sem2Cat = buildAcademicTermCatalog(legacyCal, "2027-01-03");
  assert.equal(sem2Cat.activeSemester?.semester.name, "Semester 2");
  const sem2Resolved = resolveTermSelection(sem2Cat, "current");
  assert.equal(sem2Resolved.from, "2027-01-03");
  assert.equal(sem2Resolved.to, "2027-06-15");
  assert.equal(sem2Resolved.previousTerm?.from, "2026-08-01");
  assert.equal(sem2Resolved.previousTerm?.to, "2026-12-15");

  // Full year and All options resolve cleanly
  const yearResolved = resolveTermSelection(sem2Cat, "year:2026-2027");
  assert.equal(yearResolved.from, "2026-08-01");
  assert.equal(yearResolved.to, "2027-06-15");
  assert.equal(resolveTermSelection(sem2Cat, "all").from, null);

  // Multi-year academic calendar supports 2027/2028 alongside 2026/2027
  const multiCal = {
    ...legacyCal,
    academicYears: [
      {
        id: "2027-2028",
        label: "2027/2028",
        semesters: [
          { id: "2027-2028:s1", name: "Semester 1", start: "2027-08-01", end: "2027-12-15" },
          { id: "2027-2028:s2", name: "Semester 2", start: "2028-01-03", end: "2028-06-15" },
        ],
      },
      years[0],
    ],
  };
  assert.equal(isWithinSemesterCalendar("2027-09-10", multiCal), true);
  assert.equal(isWithinSemesterCalendar("2027-07-15", multiCal), false);
  assert.equal(resolveAcademicLabelForDate(multiCal, "2027-02-10"), "2026/2027 · Semester 2");
  assert.equal(resolveAcademicLabelForDate(multiCal, "2027-10-01"), "2027/2028 · Semester 1");
});

test("workplan no-observation activities pause weekly and daily observation targets while school remains open", () => {
  const cal = {
    term2Start: "2027-01-03",
    term2End: "2027-06-15",
    holidays: [],
    holidayRanges: [],
  };
  const acts = [
    {
      startDate: "2027-01-03",
      endDate: "2027-01-04",
      activityType: "no_obs_campus",
      label: "Week 1 Campus Settling",
    },
    {
      startDate: "2027-01-05",
      endDate: "2027-01-06",
      activityType: "no_obs_office",
      label: "Week 1 Office Planning",
    },
  ];

  // Week starting Sat 2027-01-02 has 4 open school days (Jan 3, 4, 5, 6), all paused for observations
  const pausedWeek = computeAdjustedTargets({
    dailyTarget: 3,
    todayIso: "2027-01-03",
    weekStart: "2027-01-02",
    calendar: cal,
    activities: acts,
  });
  assert.equal(pausedWeek.weeklyTarget, 0);
  assert.equal(pausedWeek.dailyTargetToday, 0);
  assert.equal(pausedWeek.observationsPausedToday, true);
  assert.equal(pausedWeek.pausedDaysInWeek, 4);
  assert.equal(pausedWeek.pauseReason, "Week 1 Campus Settling");
  // Reporting calendar stays open on 2027-01-03 even though observations are paused
  assert.equal(isSchoolDay("2027-01-03", [], cal), true);
});
