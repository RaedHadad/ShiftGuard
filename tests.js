#!/usr/bin/env node
"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { demoSchedule, validateSchedule } = require("./script.js");

const date = "2026-12-01";

function assertStaffing(result, statuses, counts, coverage) {
  assert.deepEqual(result.shifts.map(shift => shift.status), statuses);
  assert.deepEqual(result.staffingCounts, {
    COVERED: 0, PARTIALLY_COVERED: 0, UNCOVERED: 0, OVERSTAFFED: 0, INVALID: 0,
    ...counts
  });
  assert.equal(Object.values(result.staffingCounts).reduce((sum, count) => sum + count, 0), result.totalShifts);
  assert.equal(result.coverage === null ? null : result.coverage.toFixed(1), coverage);
}

test("demo 1 has three fully covered shifts", () => {
  const result = validateSchedule(demoSchedule(1, date));
  assertStaffing(result, ["COVERED", "COVERED", "COVERED"], { COVERED: 3 }, "100.0");
  assert.equal(result.conflicts, 0);
  assert.deepEqual(result.issues, []);
});

test("demo 2 has two partial shifts and one unavailable employee", () => {
  const result = validateSchedule(demoSchedule(2, date));
  assertStaffing(result, ["COVERED", "PARTIALLY_COVERED", "PARTIALLY_COVERED"],
    { COVERED: 1, PARTIALLY_COVERED: 2 }, "66.7");
  assert.equal(result.conflicts, 1);
  const conflicts = result.issues.filter(issue => issue.code === "unavailable");
  assert.deepEqual(conflicts.map(issue => [issue.employeeId, issue.shiftId]), [["demo-4", "evening"]]);
  assert.equal(result.coveredTotal, 4);
});

test("demo 3 counts the empty night shift only as uncovered", () => {
  const result = validateSchedule(demoSchedule(3, date));
  assertStaffing(result, ["COVERED", "COVERED", "UNCOVERED"], { COVERED: 2, UNCOVERED: 1 }, "66.7");
  assert.equal(result.conflicts, 0);
  assert.deepEqual(result.issues.map(issue => [issue.code, issue.shiftId, issue.missing]),
    [["uncovered", "night", 2]]);
});

test("overstaffing is capped and cannot offset an uncovered shift", () => {
  const schedule = demoSchedule(3, date);
  schedule.employees[2].availability.morning = "available";
  schedule.shifts.morning.assignments.push("demo-3");
  const result = validateSchedule(schedule);
  assertStaffing(result, ["OVERSTAFFED", "COVERED", "UNCOVERED"],
    { OVERSTAFFED: 1, COVERED: 1, UNCOVERED: 1 }, "66.7");
  assert.equal(result.shifts[0].validStaff, 3);
  assert.equal(result.shifts[0].coveredStaff, 2);
});

test("invalid requirements take precedence over staffing levels", () => {
  for (const required of [undefined, "", "abc", 0, -1, 1.5, Infinity, null]) {
    for (const scenario of [1, 3]) {
      const schedule = demoSchedule(scenario, date);
      schedule.shifts.night.required = required;
      const result = validateSchedule(schedule);
      assertStaffing(result, ["COVERED", "COVERED", "INVALID"], { COVERED: 2, INVALID: 1 }, null);
      assert.deepEqual(result.issues.map(issue => issue.code), ["invalid_requirement"]);
    }
  }
});

test("duplicates and unavailable assignments are conflicts even with exact coverage", () => {
  const schedule = demoSchedule(1, date);
  schedule.shifts.morning.assignments.push("demo-1", "demo-3");
  const result = validateSchedule(schedule);
  assertStaffing(result, ["COVERED", "COVERED", "COVERED"], { COVERED: 3 }, "100.0");
  assert.equal(result.shifts[0].validStaff, 2);
  assert.equal(result.conflicts, 2);
  assert.equal(result.valid, false);
  assert.deepEqual(result.issues.map(issue => [issue.code, issue.employeeId]),
    [["duplicate", "demo-1"], ["unavailable", "demo-3"]]);
});

test("undefined availability is excluded and reported independently", () => {
  const schedule = demoSchedule(1, date);
  delete schedule.employees[0].availability.morning;
  const result = validateSchedule(schedule);
  assertStaffing(result, ["PARTIALLY_COVERED", "COVERED", "COVERED"],
    { COVERED: 2, PARTIALLY_COVERED: 1 }, "83.3");
  assert.equal(result.conflicts, 0);
  assert.deepEqual(result.issues.map(issue => issue.code), ["undefined_availability", "understaffed"]);
});
