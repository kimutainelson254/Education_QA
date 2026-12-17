import assert from "node:assert/strict";
import test from "node:test";
import { computeUserPermissions, evaluateLastHodSafeguard } from "../rules.ts";
import { matchesScopedRecord, resolveUserObservationScope } from "../scope.ts";
import { SETTING_DEFAULTS } from "../../settings/defaults.ts";

test("computeUserPermissions assigns role and section-head permissions accurately", () => {
  const quaso = computeUserPermissions({
    role: "QUASO",
    sectionHead: false,
    status: "Active",
  });
  assert.equal(quaso.has("reports"), true);
  assert.equal(quaso.has("observers"), true);
  assert.equal(quaso.has("compile"), false);
  assert.equal(quaso.has("people.manage"), false);

  const sectionHeadQuaso = computeUserPermissions({
    role: "QUASO",
    sectionHead: true,
    status: "Active",
  });
  assert.equal(sectionHeadQuaso.has("compile"), true);
  assert.equal(sectionHeadQuaso.has("teachers"), false);
  assert.equal(sectionHeadQuaso.has("people.manage"), false);

  const analyst = computeUserPermissions({
    role: "Data Analyst",
    sectionHead: false,
    status: "Active",
  });
  assert.equal(analyst.has("analyst.upload"), true);
  assert.equal(analyst.has("workplan"), true);
  assert.equal(analyst.has("observers"), true);
  assert.equal(analyst.has("all.observations"), true);

  const em = computeUserPermissions({
    role: "Education Manager",
    sectionHead: false,
    status: "Active",
  });
  assert.equal(em.has("analyst"), false);
  assert.equal(em.has("observers"), true);
  assert.equal(em.has("all.observations"), true);
  assert.equal(em.has("tracker"), false);
  assert.equal(em.has("people.manage"), false);
  assert.equal(em.has("audit.view"), false);
  assert.equal(em.has("compile"), false);

  const headteacher = computeUserPermissions({
    role: "Headteacher",
    sectionHead: false,
    status: "Active",
  });
  assert.equal(headteacher.has("lesson.observation"), true);
  assert.equal(headteacher.has("teachers"), true);
  assert.equal(headteacher.has("observers"), true);
  assert.equal(headteacher.has("teachers.edit"), false);
  assert.equal(headteacher.has("observers.edit"), false);
  assert.equal(headteacher.has("reports"), false);
  assert.equal(headteacher.has("all.observations"), false);
  assert.equal(headteacher.has("people.manage"), false);
  assert.equal(headteacher.has("verify"), false);

  const principal = computeUserPermissions({
    role: "Principal",
    sectionHead: false,
    status: "Active",
  });
  assert.equal(principal.has("lesson.observation"), true);
  assert.equal(principal.has("teachers"), true);
  assert.equal(principal.has("observers"), true);
  assert.equal(principal.has("teachers.edit"), false);
  assert.equal(principal.has("reports"), false);

  const hod = computeUserPermissions({
    role: "HOD",
    sectionHead: false,
    status: "Active",
  });
  assert.equal(hod.has("people.manage"), true);
  assert.equal(hod.has("settings.manage"), true);
  assert.equal(hod.has("audit.view"), true);

  const suspended = computeUserPermissions({
    role: "HOD",
    sectionHead: true,
    status: "Suspended",
  });
  assert.equal(suspended.size, 0);
});

test("resolveUserObservationScope separates all, section head, and self scopes", () => {
  const staff = [
    { name: "DEMO TEST Head Upper", email: "head@example.org", section: "Upper Primary", status: "Active" },
    { name: "DEMO TEST Member Upper", email: "member@example.org", section: "Upper Primary", status: "Active" },
    { name: "DEMO TEST Member Secondary", email: "sec@example.org", section: "Secondary", status: "Active" },
  ];

  const selfScope = resolveUserObservationScope({
    user: { name: "DEMO TEST Member Upper", email: "member@example.org", role: "QUASO", section: "Upper Primary", sectionHead: false },
    perms: new Set(["observers"]),
    usersList: staff,
  });
  assert.equal(selfScope.mode, "self");
  assert.equal(matchesScopedRecord(selfScope, { name: "DEMO TEST Member Upper" }), true);
  assert.equal(matchesScopedRecord(selfScope, { name: "DEMO TEST Head Upper" }), false);

  const headScope = resolveUserObservationScope({
    user: { name: "DEMO TEST Head Upper", email: "head@example.org", role: "QUASO", section: "Upper Primary", sectionHead: true },
    perms: new Set(["observers", "compile"]),
    usersList: staff,
  });
  assert.equal(headScope.mode, "section");
  assert.equal(matchesScopedRecord(headScope, { name: "DEMO TEST Member Upper" }), true);
  assert.equal(matchesScopedRecord(headScope, { name: "DEMO TEST Member Secondary" }), false);

  const analystScope = resolveUserObservationScope({
    user: { name: "DEMO TEST Analyst", email: "analyst@example.org", role: "Data Analyst", section: null, sectionHead: false },
    perms: new Set(["observers", "all.observations"]),
    usersList: staff,
  });
  assert.equal(analystScope.mode, "all");
  assert.equal(matchesScopedRecord(analystScope, { name: "DEMO TEST Member Secondary" }), true);
});

test("evaluateLastHodSafeguard blocks removing, suspending, or demoting the last active HOD", () => {
  const blockDemote = evaluateLastHodSafeguard({
    activeHodCount: 1,
    targetCurrentRole: "HOD",
    targetCurrentStatus: "Active",
    nextRole: "QUASO",
    nextStatus: "Active",
  });
  assert.equal(blockDemote.allowed, false);

  const blockSuspend = evaluateLastHodSafeguard({
    activeHodCount: 1,
    targetCurrentRole: "HOD",
    targetCurrentStatus: "Active",
    nextRole: "HOD",
    nextStatus: "Suspended",
  });
  assert.equal(blockSuspend.allowed, false);

  const allowWithSecondHod = evaluateLastHodSafeguard({
    activeHodCount: 2,
    targetCurrentRole: "HOD",
    targetCurrentStatus: "Active",
    nextRole: "QUASO",
    nextStatus: "Active",
  });
  assert.equal(allowWithSecondHod.allowed, true);

  const allowQuasoRevoke = evaluateLastHodSafeguard({
    activeHodCount: 1,
    targetCurrentRole: "QUASO",
    targetCurrentStatus: "Active",
    nextRole: "QUASO",
    nextStatus: "Revoked",
  });
  assert.equal(allowQuasoRevoke.allowed, true);
});

test("SETTING_DEFAULTS contains no staff personal emails or head names in Git", () => {
  assert.equal(SETTING_DEFAULTS.education_manager_email, "");
  assert.deepEqual(SETTING_DEFAULTS.report_scope, {});
  assert.deepEqual(SETTING_DEFAULTS.covered_by, {});
  for (const unit of SETTING_DEFAULTS.new_hargeisa_units) {
    assert.equal(unit.headName, "");
    assert.equal(unit.headEmail, "");
  }
});
