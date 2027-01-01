// Saves everything in one small JSON file (data/db.json).
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.resolve("data");
const DB_FILE = path.join(DATA_DIR, "db.json");

// aliases: WhatsApp can show the same person under two ids (a phone-number id
// and a private "lid" id). We remember both so reminders don't tag someone
// who already checked in.
// notes: things the group asked the bot to remember. history: recent chat with the bot.
const empty = () => ({ groupJid: null, members: {}, aliases: {}, notes: [], nextNote: 1, history: [], posted: {} });

let db = load();

function load() {
  try {
    return { ...empty(), ...JSON.parse(fs.readFileSync(DB_FILE, "utf8")) };
  } catch (err) {
    if (err.code === "ENOENT") return empty();
    throw err;
  }
}

function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE); // write-then-rename so a crash can't corrupt the file
}

export function getGroup() {
  return db.groupJid;
}

export function setGroup(jid) {
  db.groupJid = jid;
  save();
}

/** Get (or create) a member record. `id` is their WhatsApp id in the group. */
export function member(id, name) {
  let m = db.members[id];
  if (!m) {
    m = db.members[id] = { name: name || id.split("@")[0], days: {}, milestones: [] };
    save();
  } else if (name && m.name !== name) {
    m.name = name;
    save();
  }
  return m;
}

export function linkAlias(altId, id) {
  if (!altId || altId === id || db.aliases[altId] === id) return;
  db.aliases[altId] = id;
  save();
}

/** Map any of a person's ids to the id we store them under. */
export function resolveId(id) {
  return db.aliases[id] || id;
}

export function hasMember(id) {
  return Boolean(db.members[id]);
}

export function allMembers() {
  return Object.entries(db.members).map(([id, m]) => ({ id, ...m }));
}

/** Record a check-in. Returns false if they already checked in that day. */
export function checkIn(id, day, note) {
  const m = db.members[id];
  if (m.days[day]) {
    if (note && !m.days[day].note) {
      m.days[day].note = note;
      save();
    }
    return false;
  }
  m.days[day] = { at: new Date().toISOString(), ...(note ? { note } : {}) };
  save();
  return true;
}

export function undoCheckIn(id, day) {
  const m = db.members[id];
  if (!m?.days[day]) return false;
  delete m.days[day];
  save();
  return true;
}

export function markMilestone(id, n) {
  const m = db.members[id];
  if (m.milestones.includes(n)) return false;
  m.milestones.push(n);
  save();
  return true;
}

/** A new streak started: let them earn the milestone messages again. */
export function resetMilestones(id) {
  const m = db.members[id];
  if (m.milestones.length === 0) return;
  m.milestones = [];
  save();
}

export function gymDays(id) {
  return Object.keys(db.members[id]?.days || {});
}

// ---- Daily posts already sent, as { kind: "YYYY-MM-DD" } ----

export function getPosted() {
  return db.posted;
}

export function setPosted(kind, day) {
  db.posted[kind] = day;
  save();
}

// ---- Things to remember ----

/** Save one or more notes. Returns the saved notes with their numbers. */
export function addNotes(items, by) {
  const added = [];
  for (const raw of items) {
    const text = String(raw).trim().slice(0, 300);
    if (!text) continue;
    const note = { n: db.nextNote++, text, by, at: new Date().toISOString() };
    db.notes.push(note);
    added.push(note);
  }
  if (added.length) save();
  return added;
}

export function listNotes() {
  return db.notes;
}

/**
 * Forget notes by number ("2", "#2"), by matching text, or "all".
 * Returns the notes that were removed.
 */
export function forgetNotes(items) {
  const wanted = items.map((i) => String(i).trim().toLowerCase()).filter(Boolean);
  if (wanted.includes("all") || wanted.includes("everything")) {
    const gone = db.notes;
    db.notes = [];
    save();
    return gone;
  }
  const gone = db.notes.filter((note) =>
    wanted.some((w) => w.replace(/^#/, "") === String(note.n) || note.text.toLowerCase().includes(w)),
  );
  if (gone.length) {
    db.notes = db.notes.filter((note) => !gone.includes(note));
    save();
  }
  return gone;
}

// ---- Recent conversation with the bot (so it can follow along) ----

const HISTORY_LIMIT = 30;

export function addHistory(who, text) {
  db.history.push({ who, text: String(text).slice(0, 500), at: new Date().toISOString() });
  if (db.history.length > HISTORY_LIMIT) db.history = db.history.slice(-HISTORY_LIMIT);
  save();
}

export function recentHistory() {
  return db.history;
}
