import { test } from "node:test";
import assert from "node:assert/strict";
import { duePosts, sentAt } from "../src/catchup.js";

const at = (s) => new Date(`${s}+05:30`);

test("a missed reminder is due after 9 PM, once, and not late at night", () => {
  assert.deepEqual(duePosts({}, at("2027-01-01T20:59:00")), []);
  assert.deepEqual(duePosts({}, at("2027-01-01T21:05:00")), ["reminder"]);
  assert.deepEqual(duePosts({ reminder: "2027-01-01" }, at("2027-01-01T21:05:00")), []);
  assert.deepEqual(duePosts({ reminder: "2026-12-31" }, at("2027-01-01T21:05:00")), ["reminder"]);
  assert.deepEqual(duePosts({}, at("2027-01-01T23:00:00")), []);
  assert.deepEqual(duePosts({}, at("2027-01-01T00:10:00")), []);
});

test("the morning post is due until noon; the scoreboard only on Sunday", () => {
  assert.deepEqual(duePosts({}, at("2027-01-01T10:00:00")), ["morning"]);
  assert.deepEqual(duePosts({}, at("2027-01-01T12:00:00")), []);
  assert.deepEqual(duePosts({}, at("2027-01-03T20:30:00")), ["scoreboard"]);
});

test("late messages keep their own time; very old ones are skipped", () => {
  const now = at("2027-01-02T07:00:00");
  const sent = at("2027-01-01T20:50:00");
  assert.equal(sentAt(sent.getTime() / 1000, now).getTime(), sent.getTime());
  assert.equal(sentAt(at("2026-12-31T20:00:00").getTime() / 1000, now), null);
});
