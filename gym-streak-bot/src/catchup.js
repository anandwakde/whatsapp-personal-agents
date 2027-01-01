// What Haste should make up for after the Mac was asleep. No WhatsApp code here, so it's easy to test.
import { TIME_ZONE, today } from "./streak.js";

const MAX_AGE_HOURS = 24;

// Hours (bot time zone) in which a missed post is still worth sending.
// shortcut: matches the default times only, change these too if you set *_CRON in .env
const WINDOWS = {
  morning: { from: 8, to: 12 },
  scoreboard: { from: 20, to: 23, weekday: "Sun" },
  reminder: { from: 21, to: 23 },
};

const clock = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, hour: "numeric", hourCycle: "h23", weekday: "short" });

/** Posts that should have gone out today but didn't. `posted` is { kind: "YYYY-MM-DD" }. */
export function duePosts(posted, now = new Date()) {
  const parts = Object.fromEntries(clock.formatToParts(now).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour);
  return Object.entries(WINDOWS)
    .filter(([kind, w]) => hour >= w.from && hour < w.to && (!w.weekday || w.weekday === parts.weekday) && posted[kind] !== today(now))
    .map(([kind]) => kind);
}

/** When a WhatsApp message was sent (its timestamp is in seconds), or null if it's too old to answer. */
export function sentAt(timestamp, now = new Date()) {
  const ms = Number(timestamp) * 1000;
  if (!ms) return now;
  return now.getTime() - ms > MAX_AGE_HOURS * 3600000 ? null : new Date(ms);
}
