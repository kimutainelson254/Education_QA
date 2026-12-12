import assert from "node:assert/strict";
import test from "node:test";
import { computeUserPermissions, evaluateLastHodSafeguard } from "../rules.ts";
import { SETTING_DEFAULTS } from "../../settings/defaults.ts";

test("computeUserPermissions assigns role and section-head permissions accurately", () => {
  const quaso = computeUserPermissions({
    role: "QUASO",
    sectionHead: false,
    status: "Active",
  });
  assert.equal(quaso.has("reports"), true);
  assert.equal(quaso.has("compile"), false);
  assert.equal(quaso.has("people.manage"), false);

  const sectionHeadQuaso = computeUserPermissions({
    role: "QUASO",
    sectionHead: true,
    status: "Active",
  });
  assert.equal(sectionHeadQuaso.has("compile"), true);
  assert.equal(sectionHeadQuaso.has("teachers"), true);
  assert.equal(sectionHeadQuaso.has("people.manage"), false);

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
