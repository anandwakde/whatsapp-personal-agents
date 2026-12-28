import { test } from "node:test";
import assert from "node:assert/strict";
import { computeStreak, daysThisWeek, weekStart } from "../src/streak.js";

// 2026-12-28 is a Monday.
test("week starts on Monday", () => {
  assert.equal(weekStart("2026-12-28"), "2026-12-28");
  assert.equal(weekStart("2027-01-03"), "2026-12-28"); // Sunday
});

test("consecutive days count up", () => {
  const s = computeStreak(["2026-12-28", "2026-12-29", "2026-12-30"], "2026-12-30");
  assert.equal(s.current, 3);
  assert.equal(s.longest, 3);
});

test("today not checked in yet does not break the streak", () => {
  const s = computeStreak(["2026-12-28", "2026-12-29"], "2026-12-30");
  assert.equal(s.current, 2);
});

test("one missed day per week is free", () => {
  // Mon, Tue, (miss Wed), Thu
  const s = computeStreak(["2026-12-28", "2026-12-29", "2026-12-31"], "2026-12-31");
  assert.equal(s.current, 3);
  assert.equal(s.freeDayUsedThisWeek, true);
});

test("two missed days in one week break the streak", () => {
  // Mon, (miss Tue, Wed), Thu
  const s = computeStreak(["2026-12-28", "2026-12-31"], "2026-12-31");
  assert.equal(s.current, 1);
  assert.equal(s.longest, 1);
});

test("a free day in each of two weeks keeps the streak", () => {
  // miss Wed 30 Dec and Wed 6 Jan, gym every other day
  const days = [];
  for (let d = 28; d <= 31; d++) if (d !== 30) days.push(`2026-12-${d}`);
  for (let d = 1; d <= 7; d++) if (d !== 6) days.push(`2027-01-0${d}`);
  const s = computeStreak(days, "2027-01-07");
  assert.equal(s.current, days.length);
});

test("longest streak survives a reset", () => {
  const days = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-20"];
  const s = computeStreak(days, "2026-12-20");
  assert.equal(s.current, 1);
  assert.equal(s.longest, 4);
});

test("no check-ins at all", () => {
  assert.deepEqual(computeStreak([], "2026-12-28"), { current: 0, longest: 0, total: 0, freeDayUsedThisWeek: false });
});

test("days this week", () => {
  assert.equal(daysThisWeek(["2026-12-27", "2026-12-28", "2026-12-30"], "2026-12-30"), 2);
});
