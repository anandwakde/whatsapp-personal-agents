import { test } from "node:test";
import assert from "node:assert/strict";
import { addressed, parseIntent } from "../src/intent.js";

const ask = (t, opts) => {
  const body = addressed(t, opts);
  return body === null ? null : parseIntent(body);
};

test("ignores messages that don't mention the bot", () => {
  assert.equal(ask("gym was packed today"), null);
  assert.equal(ask("done"), null);
  assert.equal(addressed("I was hasty today"), null);
});

test("both spellings and @ work", () => {
  assert.equal(ask("Haste, I did legs today").kind, "checkin");
  assert.equal(ask("Hastee I did legs today").kind, "checkin");
  assert.equal(ask("@Haste did chest").kind, "checkin");
  assert.equal(ask("@918879754918 did chest", { mentioned: true }).kind, "checkin");
});

test("check-ins pick up what was trained", () => {
  assert.deepEqual(ask("Haste, I did legs today"), { kind: "checkin", note: "legs" });
  assert.deepEqual(ask("Haste chest and triceps done 💪"), { kind: "checkin", note: "chest, triceps" });
  assert.deepEqual(ask("Haste gym done"), { kind: "checkin", note: undefined });
  assert.deepEqual(ask("Haste ✅"), { kind: "checkin", note: undefined });
  assert.deepEqual(ask("Haste, cardio today"), { kind: "checkin", note: "cardio" });
});

test("missed and rest days", () => {
  assert.equal(ask("Haste, I missed the gym today").kind, "missed");
  assert.equal(ask("Haste today is my rest day").kind, "missed");
  assert.equal(ask("Haste didn't go today, feeling sick").kind, "missed");
  assert.equal(ask("Haste I didn't do legs").kind, "missed");
});

test("other requests", () => {
  assert.equal(ask("Haste undo").kind, "undo");
  assert.equal(ask("Haste what's my streak?").kind, "stats");
  assert.equal(ask("Haste who's winning this week?").kind, "board");
  assert.equal(ask("Hastee, introduce yourself").kind, "intro");
  assert.equal(ask("Haste who are you?").kind, "intro");
  assert.equal(ask("Haste help").kind, "help");
  assert.equal(ask("Haste").kind, "help");
  assert.equal(ask("Haste what's the weather").kind, "unknown");
});
