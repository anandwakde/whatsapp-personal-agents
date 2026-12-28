// Streak rules, kept free of WhatsApp code so they are easy to test.
//
// - Every day with a gym check-in adds 1 to the streak.
// - Each person gets ONE free missed day per week (Monday to Sunday).
//   A free day keeps the streak alive but does not add to it.
// - A second missed day in the same week breaks the streak.
// - Today never breaks a streak: there is still time to check in.

export const TIME_ZONE = process.env.BOT_TIMEZONE || "Asia/Kolkata";

const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today's date as "YYYY-MM-DD" in the bot's time zone. */
export function today(now = new Date()) {
  return dayFormatter.format(now);
}

function toUtc(day) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(day, n) {
  const date = toUtc(day);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

/** The Monday that starts the week containing `day`. */
export function weekStart(day) {
  const weekday = (toUtc(day).getUTCDay() + 6) % 7; // Monday = 0
  return addDays(day, -weekday);
}

/**
 * Work out streak numbers for one person.
 * @param {string[]} gymDays  dates ("YYYY-MM-DD") with a check-in
 * @param {string} todayStr   today's date
 * @returns {{current: number, longest: number, total: number, freeDayUsedThisWeek: boolean}}
 */
export function computeStreak(gymDays, todayStr) {
  const days = new Set(gymDays);
  const total = days.size;
  if (total === 0) {
    return { current: 0, longest: 0, total: 0, freeDayUsedThisWeek: false };
  }

  const first = [...days].sort()[0];
  let run = 0;
  let longest = 0;
  let freeWeeks = new Set(); // weeks whose free day this run has used

  for (let d = first; d <= todayStr; d = addDays(d, 1)) {
    if (days.has(d)) {
      run += 1;
      longest = Math.max(longest, run);
    } else if (d === todayStr) {
      // today is still open
    } else if (!freeWeeks.has(weekStart(d))) {
      freeWeeks.add(weekStart(d));
    } else {
      run = 0;
      freeWeeks = new Set();
    }
  }

  return {
    current: run,
    longest,
    total,
    freeDayUsedThisWeek: freeWeeks.has(weekStart(todayStr)),
  };
}

/** Number of gym days between Monday of this week and today. */
export function daysThisWeek(gymDays, todayStr) {
  const start = weekStart(todayStr);
  return gymDays.filter((d) => d >= start && d <= todayStr).length;
}

export const MILESTONES = [7, 14, 21, 30, 50, 75, 100, 150, 200, 250, 300, 365, 500, 1000];
