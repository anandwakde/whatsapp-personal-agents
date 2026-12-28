// Works out what someone meant when they talk to the bot by name.
// "Haste, I did legs today" -> { kind: "checkin", note: "legs" }

export const BOT_NAME = "Haste";

// "Haste", "Hastee", "@Haste", with any punctuation after it.
const NAME = /(^|[^\p{L}])@?haste+(?![\p{L}])[\s,:!.-]*/iu;

/** Is the bot being talked to? Returns the message without its name, or null. */
export function addressed(text, { mentioned = false } = {}) {
  // A WhatsApp @mention shows up in the text as "@<number>".
  const withoutTags = text.replace(/@\d{5,}/g, " ");
  if (NAME.test(withoutTags)) return withoutTags.replace(NAME, "$1").replace(/\s+/g, " ").trim();
  if (mentioned) return withoutTags.replace(/\s+/g, " ").trim();
  return null;
}

const WORKOUTS = [
  "full body", "upper body", "lower body", "legs", "leg", "chest", "back", "shoulders", "shoulder", "arms", "biceps",
  "triceps", "abs", "core", "glutes", "calves", "cardio", "push", "pull", "deadlifts", "deadlift", "squats", "squat",
  "bench", "hiit", "crossfit", "yoga", "running", "run", "cycling", "swimming", "swim", "boxing", "mobility", "stretching",
];
const WORKOUT_RE = new RegExp(`\\b(${WORKOUTS.join("|")})\\b`, "gi");

const UNDO = /\b(undo|remove|delete|cancel|take (it|that) back)\b/i;
const MISSED = /\b(miss(ed)?|skip(ped)?|rest\s*day|resting|off\s*day|day off|no gym|did\s*n[o']?t|not going|can'?t|could\s*n[o']?t|won'?t|sick|unwell|injured|bunk(ed)?)\b/i;
const STATS = /\b(stats?|my streak|streak|status|how am i|how'?m i)\b/i;
const BOARD = /\b(board|leader\s*board|score\s*board|scores?|ranking|rank|who'?s (winning|leading|on top))\b/i;
const CHECKIN = /\b(did|done|hit|went|go(ne)?|finished|completed|trained|train(ing)?|smashed|crushed|killed|worked out|workout|work out|session|lifted|gym)\b/i;
const INTRO = /\b(introduce|intro|who are you|about yourself|what do you do)\b/i;
const HELP = /\b(help|what can you|commands|how does this work)\b/i;

/** @returns {{kind: "intro"|"checkin"|"missed"|"undo"|"stats"|"board"|"help"|"unknown", note?: string}} */
export function parseIntent(body) {
  const text = body.trim();
  if (INTRO.test(text)) return { kind: "intro" };
  if (!text || HELP.test(text)) return { kind: "help" };
  if (UNDO.test(text)) return { kind: "undo" };
  if (MISSED.test(text)) return { kind: "missed" };
  if (BOARD.test(text)) return { kind: "board" };
  if (STATS.test(text)) return { kind: "stats" };
  const workouts = [...new Set((text.match(WORKOUT_RE) || []).map((w) => w.toLowerCase()))];
  if (CHECKIN.test(text) || workouts.length || /^(✅|💪)/u.test(text)) {
    return { kind: "checkin", note: workouts.length ? workouts.join(", ") : undefined };
  }
  return { kind: "unknown" };
}
