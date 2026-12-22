import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildIqaMonthlyReport,
  createElmReportClient,
  ElmApiError,
  ELM_UNIT_LABELS,
  resolveApiUnitLabel,
  type IqaSourceBundle,
} from "../index.ts";

function makeSampleBundle(): IqaSourceBundle {
  return {
    month: "2027-01",
    prevMonth: "2026-12",
    generatedAt: "2027-01-28T10:00:00.000Z",
    preparedBy: "Kimutai Nelson",
    thresholds: {
      greenScoreMin: 85,
      redScoreMax: 50,
      actionOverdueDays: 14,
    },
    departmentObservers: {
      allowedNames: ["Kimutai Nelson", "Mohamed Ali Mohamed", "Mahdi Mohamoud Said"],
      allowedEmails: ["kimutainelson254@gmail.com"],
      excludedLeaderNames: ["Sylvia Nzilani Ngei", "Fredrick Odhiambo Meyo"],
      aliasMap: {
        "mohamed ali": "Mohamed Ali Mohamed",
      },
    },
    current: {
      month: "2027-01",
      observations: [
        {
          id: "OBS-1",
          observedDate: "2027-01-12",
          campus: "New Hargeisa Campus",
          section: "KG",
          observerName: "Kimutai Nelson",
          observerTitle: "Head of Department",
          percentage: 90,
          scoreEarned: 27,
          scorePossible: 30,
          generalRemarks: "Strong questioning",
        },
        {
          id: "OBS-2",
          observedDate: "2027-01-13",
          campus: "New Hargeisa Campus",
          section: "Upper Primary",
          observerName: "Mohamed Ali",
          observerTitle: "QUASO",
          percentage: 80,
          scoreEarned: 24,
          scorePossible: 30,
          generalRemarks: "Needs pacing check",
        },
        // Principal observation MUST be excluded from department-only totals!
        {
          id: "OBS-PRIN",
          observedDate: "2027-01-14",
          campus: "Masalaha Secondary",
          section: "Secondary",
          observerName: "Fredrick Odhiambo Meyo",
          observerTitle: "Principal",
          percentage: 95,
          scoreEarned: 28,
          scorePossible: 30,
          generalRemarks: "Internal observation",
        },
      ],
      observationDetails: [
        {
          observationId: "OBS-1",
          observedDate: "2027-01-12",
          campus: "New Hargeisa Campus",
          section: "KG",
          observerName: "Kimutai Nelson",
          domain: "Domain 1: Professional Documents",
          indicator: "Schemes of Work",
          score: 3,
          status: "Rated",
          remark: "",
        },
        {
          observationId: "OBS-1",
          observedDate: "2027-01-12",
          campus: "New Hargeisa Campus",
          section: "KG",
          observerName: "Kimutai Nelson",
          domain: "Domain 1: Professional Documents",
          indicator: "Lesson Plan",
          score: 3,
          status: "Rated",
          remark: "",
        },
        {
          observationId: "OBS-2",
          observedDate: "2027-01-13",
          campus: "New Hargeisa Campus",
          section: "Upper Primary",
          observerName: "Mohamed Ali Mohamed",
          domain: "Domain 1: Professional Documents",
          indicator: "Schemes of Work",
          score: 2,
          status: "Rated",
          remark: "Missing dates",
        },
      ],
      dailyReports: [
        {
          id: "DAY-1",
          visitDate: "2027-01-12",
          officerName: "Kimutai Nelson",
          officerEmail: "kimutainelson254@gmail.com",
          campus: "200 Street",
          sectionVisited: "KG",
          schoolActivity: "Routine monitoring",
          generalNotes: "Morning arrival on time.",
          followUpNotes: "Verify registers next week",
          redFlags: "",
          greenFlags: "Clean compound",
          lessonPlansRating: "Good",
          schemesOfWorkRating: "Good",
          syllabusCoverage: "Good",
          isNonObservation: false,
        },
        {
          id: "DAY-OFFICE",
          visitDate: "2027-01-15",
          officerName: "Kimutai Nelson",
          officerEmail: "kimutainelson254@gmail.com",
          campus: "Main Office",
          sectionVisited: "",
          schoolActivity: "Office work",
          generalNotes: "Data review",
          followUpNotes: "",
          redFlags: "",
          greenFlags: "",
          lessonPlansRating: "Not Checked",
          schemesOfWorkRating: "Not Checked",
          syllabusCoverage: "Not Checked",
          isNonObservation: true,
        },
      ],
      workplans: [
        {
          officerName: "Kimutai Nelson",
          workDate: "2027-01-12",
          location: "Campus",
          campus: "200 Street",
          sectionVisited: "KG",
          focusNotes: "KG numeracy checks",
        },
        {
          officerName: "Kimutai Nelson",
          workDate: "2027-01-13",
          location: "Campus",
          campus: "New Hargeisa Campus",
          sectionVisited: "Upper Primary",
          focusNotes: "Arabic pacing",
        },
      ],
      monthlyReports: [
        {
          officerName: "Kimutai Nelson",
          month: "2027-01",
          overview: "Smooth reopening across KG and Primary.",
          keyIssues: "Schemes updating late in Upper Primary",
          commendations: "Strong phonics lessons observed in KG.",
          prioritiesNextMonth: "Follow up on Upper Primary schemes.",
        },
      ],
      compiledReports: [],
    },
    previous: {
      month: "2026-12",
      observations: [
        {
          id: "OBS-PREV",
          observedDate: "2026-12-05",
          campus: "Sacadadiin",
          section: "Lower Primary",
          observerName: "Kimutai Nelson",
          observerTitle: "HOD",
          percentage: 88,
          scoreEarned: 26,
          scorePossible: 30,
          generalRemarks: "Solid lesson",
        },
      ],
      observationDetails: [],
      dailyReports: [],
      workplans: [],
      monthlyReports: [],
      compiledReports: [],
    },
    actionItems: [
      {
        id: "ACT-1",
        createdAt: "2027-01-13",
        weekStart: "2027-01-10",
        officerName: "Mohamed Ali Mohamed",
        ownerName: "Justice Masolo",
        campus: "Badacas Upper Primary",
        category: "Curriculum Integrity",
        issueTitle: "Schemes of work behind schedule",
        issue: "Three teachers had outdated Term 1 schemes.",
        actionTitle: "Check updated Term 1 schemes",
        actionPlan: "Campus check on all Grade 5-8 schemes",
        priority: "High",
        dueDate: "2027-01-20",
        status: "Open",
        closedOn: null,
        closureNote: null,
        safeguarding: "No",
      },
      {
        id: "ACT-SAFE",
        createdAt: "2027-01-14",
        weekStart: "2027-01-10",
        officerName: "Kimutai Nelson",
        ownerName: "HOD",
        campus: "Main KG",
        category: "Safety & Facilities",
        issueTitle: "Confidential safeguarding note",
        issue: "Private case",
        actionTitle: "Private follow-up",
        actionPlan: "Handle privately",
        priority: "High",
        dueDate: "2027-01-18",
        status: "Open",
        closedOn: null,
        closureNote: null,
        safeguarding: "Yes",
      },
    ],
    nextMonthWorkplans: [],
    nextMonthActivities: [],
    savedPlan: [
      {
        activity: "Verify Term 1 schemes completion at Badacas Upper Primary",
        where: "E3/UP – Upper Primary Badacas",
        date: "2027-02-04",
        owner: "Head of IQA",
      },
    ],
  };
}

test("resolveApiUnitLabel maps all 13 ELM campus units with en dashes and rejects Main Office", () => {
  assert.equal(resolveApiUnitLabel("Main KG", "KG"), ELM_UNIT_LABELS[0]);
  assert.equal(resolveApiUnitLabel("New Hargeisa Campus", "KG"), "E6/NHK – New Hargeisa Kindergarten");
  assert.equal(
    resolveApiUnitLabel("New Hargeisa Campus", "Lower Primary"),
    "E7/NHP – New Hargeisa Primary"
  );
  assert.equal(
    resolveApiUnitLabel("New Hargeisa Campus", "Upper Primary"),
    "E7/NHP – New Hargeisa Primary"
  );
  assert.equal(
    resolveApiUnitLabel("New Hargeisa Campus", "Secondary"),
    "E8/NHS – New Hargeisa Secondary"
  );
  assert.equal(resolveApiUnitLabel("200 Street", "KG"), "E12/CK – 200RD Kindergarten");
  assert.equal(resolveApiUnitLabel("200 Street", "Upper Primary"), "E13/CP – 200RD Primary");
  assert.equal(resolveApiUnitLabel("Main Office", ""), null);
  assert.equal(resolveApiUnitLabel("200 Street", ""), null);
});

test("buildIqaMonthlyReport filters to department observations, excludes safeguarding, and formats API schema", () => {
  const result = buildIqaMonthlyReport(makeSampleBundle(), { todayIso: "2027-01-25" });
  const { data, meta } = result;

  assert.equal(meta.departmentObservationsCount, 2);
  assert.equal(meta.excludedNonDepartmentObservationsCount, 1);
  assert.equal(data.preparedBy, "Kimutai Nelson");
  assert.equal(data.kpis.length, 8);
  assert.equal(data.kpis[0].target, "100%");
  assert.equal(data.kpis[0].actual, "50"); // 1 of 2 planned visits logged
  assert.equal(data.kpis[1].actual, "2");
  assert.equal(data.kpis[1].last, "1");
  assert.equal(data.kpis[7].target, "0");
  assert.equal(data.kpis[7].actual, "1"); // ACT-1 overdue; ACT-SAFE excluded

  // Visits excludes Main Office
  assert.equal(data.visits.length, 1);
  assert.equal(data.visits[0].unit, "E12/CK – 200RD Kindergarten");
  assert.equal(data.visits[0].focus, "KG numeracy checks");

  // Observations omits `pc` and only includes department units (Masalaha Secondary Principal excluded)
  assert.equal(data.observations.length, 2);
  for (const row of data.observations) {
    assert.equal("pc" in row, false);
    assert.equal(typeof row.observed, "string");
    assert.equal(typeof row.good, "string");
  }

  // Curriculum percentages omit `%` sign
  assert.ok(data.curriculum.every((c) => !c.coverage.includes("%") && !c.sow.includes("%")));

  // Action plan and challenges exclude safeguarding
  assert.equal(data.actionPlan.length, 1);
  assert.equal(data.actionPlan[0].unit, "E3/UP – Upper Primary Badacas");
  assert.equal(data.actionPlan[0].priority, "P1");
  assert.equal(data.actionPlan[0].status, "Overdue");
  assert.equal(data.challenges.length, 1);
  assert.equal(data.challenges[0].impact, "High");
  assert.equal(data.plan.length, 1);
});

test("ElmReportApiClient retries 500s, does not retry 400/401, and handles PDF upload validation", async () => {
  let calls = 0;
  const mockFetch: typeof fetch = async (input) => {
    calls++;
    const url = String(input);
    if (url.endsWith("/me")) {
      if (calls === 1) {
        return new Response(JSON.stringify({ error: "Temporary failure" }), { status: 500 });
      }
      return new Response(JSON.stringify({ unit: "iqa", name: "Kimutai Nelson" }), { status: 200 });
    }
    if (url.endsWith("/report/current/submit")) {
      return new Response(JSON.stringify({ error: "Month is closed" }), { status: 400 });
    }
    return new Response("{}", { status: 200 });
  };

  const client = createElmReportClient({
    apiKey: "elm_test_key_1234567890",
    baseUrl: "https://example.test/api/v1",
    fetchImpl: mockFetch,
    retryDelaysMs: [1, 1],
    sleepFn: async () => {},
  });

  const me = await client.whoAmI();
  assert.equal(me.unit, "iqa");
  assert.equal(calls, 2);

  // 400 must fail immediately without retries and preserve exact message
  await assert.rejects(
    () => client.submit("current"),
    (err: unknown) =>
      err instanceof ElmApiError && err.status === 400 && err.message === "Month is closed"
  );
  assert.equal(calls, 3);

  // Invalid PDF file fails fast before network call
  const tmpFile = path.join(os.tmpdir(), `elm-bad-${Date.now()}.txt`);
  fs.writeFileSync(tmpFile, "not a pdf");
  try {
    await assert.rejects(
      () => client.uploadPdf("current", tmpFile),
      (err: unknown) => err instanceof ElmApiError && err.status === 400
    );
  } finally {
    fs.unlinkSync(tmpFile);
  }
});
