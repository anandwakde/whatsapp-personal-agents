// Works out what someone meant when they talk to the bot by name.
// "Haste, I did legs today" -> { kind: "checkin", note: "legs" }

export const BOT_NAME = "Haste";

// "Haste", "Hastee", "@Haste", Devanagari spellings, with any punctuation after it.
const NAME = /(^|[^\p{L}\p{M}])@?(?:haste+|हेस्ट|हास्ट|हस्टी|हास्टी|हेस्टी|हस्ते|हास्ते)(?![\p{L}\p{M}])[\s,:!.-]*/iu;

/** Is the bot being talked to? Returns the message without its name, or null. */
export function addressed(text, { mentioned = false } = {}) {
  // A WhatsApp @mention shows up in the text as "@<number>".
  const withoutTags = text.replace(/@\d{5,}/g, " ");
  if (NAME.test(withoutTags)) return withoutTags.replace(NAME, "$1").replace(/[^\S\n]+/g, " ").trim();
  if (mentioned) return withoutTags.replace(/[^\S\n]+/g, " ").trim();
  return null;
}

const WORKOUTS = [
  "full body", "upper body", "lower body", "legs", "leg", "chest", "back", "shoulders", "shoulder", "arms", "biceps",
  "triceps", "abs", "core", "glutes", "calves", "cardio", "push", "pull", "deadlifts", "deadlift", "squats", "squat",
  "bench", "hiit", "crossfit", "yoga", "running", "run", "cycling", "swimming", "swim", "boxing", "mobility", "stretching",
];
const WORKOUT_RE = new RegExp(`\\b(${WORKOUTS.join("|")})\\b`, "i");
const workoutsIn = (text) => {
  const found = [...new Set((text.match(new RegExp(WORKOUT_RE.source, "gi")) || []).map((w) => w.toLowerCase()))];
  return found.length ? found.join(", ") : undefined;
};

const UNDO = /\b(undo|remove|delete|cancel|take (it|that) back)\b/i;
// Hindi / Marathi typed in English letters.
const CHECKIN_HI = /\b(gym|workout|legs?|chest|back|cardio)\s*(gaya|gayi|gelo|geli|ho\s*gaya|kar\s*liya|kar\s*li|kela|keli|zala|jhala)\b/i;
const MISSED_HI = /\b(gym|workout|aaj)\b.{0,25}\b(nahi|nahin|nai|naahi|nahi\s*gaya|nahi\s*gelo)\b|\bchh?utti\b|\baaram\b/i;
const REMEMBER = /^(?:please\s+|pls\s+)?(?:remember|note(?:\s+down)?|save|yaad\s+rakh(?:na|o)?|lakshat\s+thev)\b(?:\s+that)?[\s:,-]*([\s\S]*)$/i;
const FORGET = /^(?:please\s+|pls\s+)?(?:forget|bhool\s+ja(?:o)?|visar)\b[\s:,-]*([\s\S]*)$/i;
const RECALL = /\b(what do you remember|what did (?:i|we) (?:tell|ask)|memory|memories|my notes|notes|kya yaad|kay lakshat)\b/i;

/** "1) a\n2) b" or "a; b" -> ["a", "b"] */
export function splitItems(text) {
  return text
    .split(/\n|;|\s+(?=\d+[.)]\s)/)
    .map((x) => x.replace(/^\s*(?:\d+[.)]|[-•*])\s*/, "").trim())
    .filter(Boolean);
}

const MISSED = /\b(miss(ed)?|skip(ped)?|rest\s*day|resting|off\s*day|day off|no gym|did\s*n[o']?t|not going|can'?t|could\s*n[o']?t|won'?t|sick|unwell|injured|bunk(ed)?)\b/i;
const STATS = /\b(stats?|my streak|streak|status|how am i|how'?m i)\b/i;
const BOARD = /\b(board|leader\s*board|score\s*board|scores?|ranking|rank|who'?s (winning|leading|on top))\b/i;
const CHECKIN = /\b(did|done|hit|went|go(ne)?|finished|completed|trained|train(ing)?|smashed|crushed|killed|worked out|workout|work out|session|lifted|gym)\b/i;
const INTRO = /\b(introduce|intro|who are you|about yourself|what do you do)\b/i;
const HELP = /\b(help|what can you|commands|how does this work)\b/i;

/** @returns {{kind: "intro"|"checkin"|"missed"|"undo"|"stats"|"board"|"help"|"remember"|"forget"|"recall"|"unknown", note?: string, items?: string[]}} */
export function parseIntent(body) {
  const text = body.trim();
  if (INTRO.test(text)) return { kind: "intro" };
  if (!text || HELP.test(text)) return { kind: "help" };
  const rem = text.match(REMEMBER);
  if (rem) return rem[1].trim() ? { kind: "remember", items: splitItems(rem[1]) } : { kind: "recall" };
  const fgt = text.match(FORGET);
  if (fgt) return { kind: "forget", items: fgt[1].trim() ? splitItems(fgt[1]) : [] };
  if (RECALL.test(text)) return { kind: "recall" };
  if (UNDO.test(text)) return { kind: "undo" };
  if (MISSED.test(text) || MISSED_HI.test(text)) return { kind: "missed" };
  if (CHECKIN_HI.test(text)) return { kind: "checkin", note: workoutsIn(text) };
  if (BOARD.test(text)) return { kind: "board" };
  if (STATS.test(text)) return { kind: "stats" };
  const isQuestion = /\?\s*$/.test(text);
  if (!isQuestion && (CHECKIN.test(text) || WORKOUT_RE.test(text) || /^(✅|💪)/u.test(text))) {
    return { kind: "checkin", note: workoutsIn(text) };
  }
  return { kind: "unknown" };
}
