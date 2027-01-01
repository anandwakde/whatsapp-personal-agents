// Haste, the gym streak bot: runs as a spare WhatsApp number inside one group.
import makeWASocket, {
  Browsers,
  downloadMediaMessage,
  DisconnectReason,
  fetchLatestBaileysVersion,
  isJidGroup,
  jidNormalizedUser,
  normalizeMessageContent,
  useMultiFileAuthState,
} from "baileys";
import cron from "node-cron";
import pino from "pino";
import qrcode from "qrcode-terminal";
import QRImage from "qrcode";
import { writeFileSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";

import * as store from "./store.js";
import { computeStreak, daysThisWeek, MILESTONES, TIME_ZONE, today } from "./streak.js";
import * as say from "./motivate.js";
import { addressed, parseIntent, BOT_NAME } from "./intent.js";
import * as brain from "./brain.js";
import { duePosts, sentAt } from "./catchup.js";
import { smallTalk } from "./smalltalk.js";
import { GYM_CAPTIONS, makeGif, makeMeme, makeSticker, parseMediaRequest } from "./media.js";

const REMINDER_CRON = process.env.REMINDER_CRON || "0 21 * * *"; // 9 PM daily
const SCOREBOARD_CRON = process.env.SCOREBOARD_CRON || "0 20 * * 0"; // Sunday 8 PM
const MORNING_CRON = process.env.MORNING_CRON || "0 8 * * *"; // 8 AM daily
const MORNING_TEMPLATE = "data/morning-template.jpg"; // kept out of git: it's a photo of a real person

// A different caption each day, cycling through the list.
const MORNING_CAPTIONS = [
  ["GOOD MORNING", "AB GYM JAO"],
  ["UTH JAA", "STREAK KHATRE MEIN HAI"],
  ["ALARM BAJ GAYA?", "TOH GYM JAO"],
  ["CHAI BAAD MEIN", "PEHLE GYM"],
  ["SNOOZE MAT KAR", "WARNA STREAK BHI SNOOZE HOGI"],
  ["RISE AND GRIND", "NO EXCUSES TODAY"],
  ["MONDAY HO YA SUNDAY", "KOI FARAK NAHI. GYM JAO"],
  ["BISTAR CHHOD", "DUMBBELL PAKAD"],
];

const INTRO = `👋 Hey gang, I'm *${BOT_NAME}*, the newest member of this group.

Day job: gym buddy. I keep score of who hits the gym, guard your streaks 🔥 and nag you (lovingly) when you don't.
Side hustle: memes, GIFs and stickers from your photos, gym jokes, motivation and remembering stuff for you. Roast me and I *will* roast back 😏

*Quick tour.* Just say my name:
✅ "${BOT_NAME}, did legs today" → logs your gym day + what you trained
😴 "${BOT_NAME}, aaj rest day" → I'll tell you if your streak is safe
📈 "${BOT_NAME}, my streak" / "${BOT_NAME}, who's winning?"
📝 "${BOT_NAME}, remember: 1) protein order Friday 2) Rahul owes 500"
🧠 "${BOT_NAME}, what do you remember?" / "${BOT_NAME}, forget 2"
🖼️ Photo + caption "${BOT_NAME} meme: top text | bottom text" (or "${BOT_NAME} gif", "${BOT_NAME} sticker")
💬 "${BOT_NAME}, tu kaise h?" / "${BOT_NAME}, joke suna" → English, Hinglish, Marathi sab chalega

*The gym rules*
• Every gym day = +1 to your streak
• 1 free miss per week (Mon to Sun). Miss 2 and the streak goes back to 0
• 9 PM: I tag anyone who hasn't checked in 👀
• Sunday 8 PM: weekly scoreboard, the winner gets the 👑

First one to check in today sets the tone 💪`;

const HELP = `🏋️ Just say my name:
• "${BOT_NAME}, did legs today" - check in
• "${BOT_NAME}, rest day" - is my streak safe?
• "${BOT_NAME}, my streak" / "${BOT_NAME}, who's winning?"
• "${BOT_NAME}, remember ..." / "what do you remember?" / "forget 2"
• "${BOT_NAME}, undo" - remove today's check-in
• "${BOT_NAME}, introduce yourself" - the full tour
• Photo + "${BOT_NAME} meme: top | bottom" / "${BOT_NAME} gif" / "${BOT_NAME} sticker"
• "${BOT_NAME}, joke suna" / "${BOT_NAME}, motivate me"
English, Hinglish, Marathi sab chalega 🙂`;

let sock = null;

const handleOf = (id) => id.split("@")[0].split(":")[0];

function textOf(msg) {
  const c = normalizeMessageContent(msg.message);
  if (!c) return "";
  return (
    c.conversation ||
    c.extendedTextMessage?.text ||
    c.imageMessage?.caption ||
    c.videoMessage?.caption ||
    ""
  ).trim();
}

function mentionsBot(msg) {
  const c = normalizeMessageContent(msg.message);
  const jids = c?.extendedTextMessage?.contextInfo?.mentionedJid || [];
  const mine = new Set([sock?.user?.id, sock?.user?.lid].filter(Boolean).map(jidNormalizedUser));
  return jids.some((j) => mine.has(jidNormalizedUser(j)));
}

async function send(text, { quoted, mentions } = {}) {
  const group = store.getGroup();
  if (!group || !sock) return;
  await sock.sendMessage(group, { text, ...(mentions ? { mentions } : {}) }, quoted ? { quoted } : {});
}

async function handleMessage(msg) {
  const chat = msg.key.remoteJid;
  if (!isJidGroup(chat) || msg.key.fromMe) return;

  const text = textOf(msg);
  if (!text) return;
  const sent = sentAt(msg.messageTimestamp);
  if (!sent) return;
  const lower = text.toLowerCase();

  // First-time setup: someone types !setup in the group.
  if (!store.getGroup()) {
    if (lower === "!setup") {
      store.setGroup(chat);
      await sock.sendMessage(chat, { text: INTRO });
      console.log(`[setup] tracking group ${chat}`);
    }
    return;
  }
  if (chat !== store.getGroup()) return;

  const rawId = msg.key.participant;
  if (!rawId) return;
  const id = store.resolveId(rawId);
  store.linkAlias(msg.key.participantAlt, id);
  const name = msg.pushName || undefined;
  const day = today(sent); // a message that arrives late still counts for the day it was sent

  const body = addressed(text, { mentioned: mentionsBot(msg) });
  if (body === null) return; // not talking to the bot
  const intent = parseIntent(body);
  const person = store.member(id, name);
  const reply = (t) => send(t, { quoted: msg });

  // The tour is a fixed message so it always looks the same.
  if (intent.kind === "intro") {
    store.addHistory(person.name, text);
    store.addHistory(BOT_NAME, "(posted the introduction tour)");
    await send(INTRO);
    return;
  }

  // Memes / GIFs / stickers from a photo (sent with the message, or the photo being replied to).
  const media = parseMediaRequest(body);
  if (media) {
    const photo = photoIn(msg);
    if (photo && !/\?\s*$/.test(body)) {
      await makeFromPhoto(photo, media, msg, person);
      return;
    }
    await send(smallTalk(body, person.name), { quoted: msg }); // explains how it works
    return;
  }

  const act = actionsFor(id, person, day);

  // 1) Claude: free conversation, any language, uses the actions as tools.
  await sock.sendPresenceUpdate("composing", chat).catch(() => {});
  const answer = await brain.talk({
    text: body,
    context: {
      speaker: person.name,
      today: day,
      members: store.allMembers().map((m) => {
        const days = store.gymDays(m.id);
        return { name: m.name, streak: computeStreak(days, day).current, week: daysThisWeek(days, day), today: days.includes(day) };
      }),
      notes: store.listNotes(),
      history: store.recentHistory(),
    },
    actions: {
      log_gym_checkin: ({ note }) => act.checkIn(note?.trim() || undefined),
      rest_day: () => act.rest(),
      undo_checkin: () => act.undo(),
      get_stats: ({ person: who }) => act.stats(who),
      get_scoreboard: () => ({ rows: scoreRows(day) }),
      remember: ({ items }) => act.remember(items),
      forget: ({ items }) => act.forget(items),
    },
  });
  await sock.sendPresenceUpdate("paused", chat).catch(() => {});
  if (answer) {
    store.addHistory(person.name, text);
    store.addHistory(BOT_NAME, answer);
    await reply(answer);
    return;
  }

  // 2) No Claude: simple rules.
  switch (intent.kind) {
    case "help":
      return reply(HELP);
    case "checkin": {
      const r = act.checkIn(intent.note);
      if (r.already) return reply(`Already logged today, ${person.name} ✅${r.note ? ` (noted: ${r.note})` : ""}`);
      return reply(
        r.milestone
          ? await say.milestoneReply({ name: person.name, streak: r.streak })
          : await say.checkInReply({ name: person.name, streak: r.streak, longest: r.longest, note: r.note }),
      );
    }
    case "missed": {
      const r = act.rest();
      if (r.alreadyCheckedIn) return reply(`You're already checked in today, ${person.name} ✅ Say "${BOT_NAME}, undo" if that was a mistake.`);
      if (r.streak === 0) return reply(`😴 Noted, ${person.name}. No streak to protect yet, so tomorrow's a fresh start 💪`);
      if (r.streakSafe) return reply(`😴 Rest day noted, ${person.name}. That's your free day for this week, so your ${r.streak}-day streak 🔥 is safe.`);
      return reply(`⚠️ Careful, ${person.name}: you've already used this week's free day. Missing today resets your ${r.streak}-day streak. Still time to sneak in a session 👀`);
    }
    case "undo":
      return reply(act.undo().removed ? `↩️ Removed today's check-in for ${person.name}.` : `Nothing to undo today, ${person.name}.`);
    case "stats": {
      const r = act.stats("");
      return reply(
        `📈 *${r.name}*\nCurrent streak: ${r.current} 🔥\nLongest streak: ${r.longest}\nTotal gym days: ${r.total}\nThis week: ${r.thisWeek}\nToday: ${r.checkedInToday ? "✅ checked in" : "⏳ not yet"}\nFree day this week: ${r.freeDayAvailable ? "still available" : "used"}`,
      );
    }
    case "board":
      return postScoreboard({ quoted: msg });
    case "remember": {
      const r = act.remember(intent.items);
      return reply(`📝 Noted!\n${r.saved.map((x) => `#${x.n} ${x.text}`).join("\n")}`);
    }
    case "recall": {
      const notes = store.listNotes();
      return reply(notes.length ? `🧠 Here's what I remember:\n${notes.map((x) => `#${x.n} ${x.text} (${x.by})`).join("\n")}` : "🧠 My memory list is empty. Tell me \"Haste, remember ...\"");
    }
    case "forget": {
      if (!intent.items.length) return reply(`Forget what? Say "${BOT_NAME}, forget 2" or "${BOT_NAME}, forget everything".`);
      const r = act.forget(intent.items);
      return reply(r.removed.length ? `🗑️ Forgot:\n${r.removed.map((x) => `#${x.n} ${x.text}`).join("\n")}` : "Couldn't find that in my list 🤔");
    }
    default:
      return reply(smallTalk(body, person.name));
  }
}

/** The photo in this message, or in the message it replies to, ready to download. */
function photoIn(msg) {
  const c = normalizeMessageContent(msg.message);
  if (c?.imageMessage) return msg;
  const ctx = c?.extendedTextMessage?.contextInfo;
  const quoted = ctx?.quotedMessage && normalizeMessageContent(ctx.quotedMessage);
  if (!quoted?.imageMessage) return null;
  return {
    key: { remoteJid: msg.key.remoteJid, id: ctx.stanzaId, participant: ctx.participant, fromMe: false },
    message: { imageMessage: quoted.imageMessage },
  };
}

async function makeFromPhoto(photoMsg, { kind, top, bottom }, msg, person) {
  if (!top && !bottom) [top, bottom] = GYM_CAPTIONS[Math.floor(Math.random() * GYM_CAPTIONS.length)];
  try {
    const photo = await downloadMediaMessage(photoMsg, "buffer", {}, { reuploadRequest: sock.updateMediaMessage });
    const group = store.getGroup();
    if (kind === "sticker") await sock.sendMessage(group, { sticker: await makeSticker(photo, top, bottom) }, { quoted: msg });
    else if (kind === "gif") await sock.sendMessage(group, { video: await makeGif(photo, top, bottom), gifPlayback: true }, { quoted: msg });
    else await sock.sendMessage(group, { image: await makeMeme(photo, top, bottom) }, { quoted: msg });
    store.addHistory(person.name, `(asked for a ${kind})`);
  } catch (err) {
    console.warn(`[media] couldn't make the ${kind}: ${err.message}`);
    await send(`😵 Couldn't make that ${kind}, ${person.name}. Try sending the photo again with the caption "Haste ${kind}".`, { quoted: msg });
  }
}

/** The things Haste can do for the person talking to it. Each returns plain facts. */
function actionsFor(id, person, day) {
  return {
    checkIn(note) {
      if (!store.checkIn(id, day, note)) return { already: true, note: store.member(id).days[day]?.note };
      const s = computeStreak(store.gymDays(id), day);
      if (s.current === 1) store.resetMilestones(id);
      const milestone = MILESTONES.includes(s.current) && store.markMilestone(id, s.current);
      return { logged: true, streak: s.current, longest: s.longest, milestone, note };
    },
    rest() {
      const days = store.gymDays(id);
      if (days.includes(day)) return { alreadyCheckedIn: true };
      const s = computeStreak(days, day);
      return { streak: s.current, streakSafe: !s.freeDayUsedThisWeek, freeDayAlreadyUsedThisWeek: s.freeDayUsedThisWeek };
    },
    undo() {
      return { removed: store.undoCheckIn(id, day) };
    },
    stats(who) {
      const q = (who || "").trim().toLowerCase();
      const m = (q && store.allMembers().find((x) => x.name.toLowerCase().includes(q))) || { id, ...person };
      if (q && m.id === id && !person.name.toLowerCase().includes(q)) return { error: `no member called ${who}` };
      const days = store.gymDays(m.id);
      const s = computeStreak(days, day);
      return {
        name: m.name, current: s.current, longest: s.longest, total: s.total, thisWeek: daysThisWeek(days, day),
        checkedInToday: days.includes(day), freeDayAvailable: !s.freeDayUsedThisWeek,
      };
    },
    remember(items) {
      return { saved: store.addNotes(items, person.name).map(({ n, text }) => ({ n, text })) };
    },
    forget(items) {
      return { removed: store.forgetNotes(items).map(({ n, text }) => ({ n, text })) };
    },
  };
}

/** Everyone in the group except the bot itself, as stored member ids. */
async function groupPeople() {
  const group = store.getGroup();
  const ids = new Set(store.allMembers().map((m) => m.id));
  try {
    const meta = await sock.groupMetadata(group);
    const mine = new Set([sock.user?.id, sock.user?.lid].filter(Boolean).map(jidNormalizedUser));
    for (const p of meta.participants) {
      const alts = [p.id, p.lid, p.phoneNumber].filter(Boolean).map(jidNormalizedUser);
      if (alts.some((a) => mine.has(a))) continue;
      const known = alts.map(store.resolveId).find((a) => store.hasMember(a));
      const id = known || p.id;
      for (const a of alts) store.linkAlias(a, id);
      ids.add(id);
    }
  } catch (err) {
    console.warn(`[group] couldn't read group members: ${err.message}`);
  }
  return [...ids];
}

async function sendMorning() {
  const group = store.getGroup();
  if (!group || !sock) return;
  const day = today();
  const dayNumber = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86400000);
  const [top, bottom] = MORNING_CAPTIONS[dayNumber % MORNING_CAPTIONS.length];

  const leaders = scoreRows(day).filter((r) => r.streak > 0).sort((a, b) => b.streak - a.streak);
  const streakLine = leaders.length ? `\n🔥 Top streak: ${leaders[0].name} (${leaders[0].streak} days). Who's catching up?` : "";
  const caption = `☀️ Good morning gang!${streakLine}\nBack from the gym? Tell me "Haste, done" 💪`;

  let image;
  try {
    image = await makeMeme(await readFile(MORNING_TEMPLATE), top, bottom);
  } catch (err) {
    console.warn(`[morning] no meme (${err.message}), sending text only`);
  }
  await sock.sendMessage(group, image ? { image, caption } : { text: caption });
  store.addHistory(BOT_NAME, "(posted the good-morning meme)");
  console.log(`[morning] posted for ${day}: ${top} / ${bottom}`);
}

async function sendReminder() {
  if (!store.getGroup() || !sock) return;
  const day = today();
  const missing = [];
  for (const id of await groupPeople()) {
    const person = store.member(id);
    if (store.gymDays(id).includes(day)) continue;
    missing.push({ id, name: person.name, handle: handleOf(id), streak: computeStreak(store.gymDays(id), day).current });
  }
  if (missing.length === 0) {
    await send("🎉 Everyone hit the gym today. Full house!");
    return;
  }
  await send(await say.reminderMessage(missing), { mentions: missing.map((p) => p.id) });
}

/** This week's numbers for everyone who has talked to the bot, best first. */
function scoreRows(day) {
  return store
    .allMembers()
    .map((m) => {
      const days = store.gymDays(m.id);
      return { name: m.name, daysThisWeek: daysThisWeek(days, day), streak: computeStreak(days, day).current };
    })
    .sort((a, b) => b.daysThisWeek - a.daysThisWeek || b.streak - a.streak);
}

async function postScoreboard({ quoted } = {}) {
  if (!store.getGroup() || !sock) return;
  const day = today();
  const rows = (await groupPeople())
    .map((id) => {
      const person = store.member(id);
      const days = store.gymDays(id);
      return { name: person.name, week: daysThisWeek(days, day), streak: computeStreak(days, day).current };
    })
    .sort((a, b) => b.week - a.week || b.streak - a.streak);
  if (rows.length === 0) return;
  const top = rows[0].week;
  const lines = rows.map((r, i) => {
    const badge = r.week === top && top > 0 ? "👑" : `${i + 1}.`;
    return `${badge} ${r.name}: ${r.week}/7 days, streak ${r.streak} 🔥`;
  });
  const intro = quoted ? "📊 *This week so far*" : await say.weeklyIntro(rows);
  await send(`${intro}\n\n${lines.join("\n")}`, { quoted });
}

const POSTS = { morning: sendMorning, reminder: sendReminder, scoreboard: postScoreboard };

/** Send a daily post at most once a day. Marked first so two triggers can't both send it. */
async function postOnce(kind) {
  const day = today();
  const before = store.getPosted()[kind];
  if (before === day || !store.getGroup()) return;
  store.setPosted(kind, day);
  try {
    await POSTS[kind]();
  } catch (err) {
    store.setPosted(kind, before);
    console.error(`[${kind}] ${err.message}`);
  }
}

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState("auth");
  const { version } = await fetchLatestBaileysVersion();

  sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: "warn" }),
    browser: Browsers.macOS("Desktop"),
    markOnlineOnConnect: false,
  });

  sock.ev.on("creds.update", saveCreds);

  const pairNumber = process.env.PAIR_NUMBER?.replace(/\D/g, "");
  if (pairNumber && !state.creds.registered) {
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(pairNumber);
        console.log(`\nOn the spare phone: WhatsApp → Linked devices → Link a device → "Link with phone number instead"\nEnter this code: ${code}\n`);
      } catch (err) {
        console.error(`[pair] couldn't get a pairing code: ${err.message}`);
      }
    }, 3000);
  }

  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr && !pairNumber) {
      console.log("\nScan this with the SPARE phone: WhatsApp → Linked devices → Link a device\n");
      qrcode.generate(qr, { small: true });
      // Also save it as a picture that refreshes itself, easier to scan than text.
      QRImage.toDataURL(qr, { width: 420, margin: 2 }).then((url) => {
        writeFileSync("qr.html", `<!DOCTYPE html><meta http-equiv="refresh" content="5"><title>Link WhatsApp</title><body style="font-family:sans-serif;text-align:center;padding:40px"><h2>Scan with WhatsApp Business → Linked devices → Link a device</h2><img src="${url}"><p>This page refreshes by itself.</p></body>`);
        console.log("[qr] also saved as qr.html, open it in a browser to scan");
      });
    }
    if (connection === "open") {
      console.log(`[whatsapp] connected as ${sock.user?.id}`);
      rmSync("qr.html", { force: true });
      if (!store.getGroup()) console.log('[setup] add this number to your group, then type "!setup" in the group.');
      // Make up for posts missed while the Mac slept, after late check-ins have had time to arrive.
      setTimeout(async () => {
        for (const kind of duePosts(store.getPosted())) await postOnce(kind);
      }, 10000);
    }
    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        console.error('[whatsapp] logged out. Delete the "auth" folder and start again to re-link.');
        process.exit(1);
      }
      console.log(`[whatsapp] connection closed (${code ?? "unknown"}), reconnecting...`);
      setTimeout(start, 3000);
    }
  });

  // "append" messages are the ones sent while the Mac was asleep; sentAt() drops very old ones.
  sock.ev.on("messages.upsert", async ({ messages }) => {
    for (const msg of messages) {
      try {
        await handleMessage(msg);
      } catch (err) {
        console.error(`[message] ${err.stack || err.message}`);
      }
    }
  });
}

cron.schedule(MORNING_CRON, () => postOnce("morning"), { timezone: TIME_ZONE });
// `kill -USR2 <pid>` sends the morning post right now (handy for testing).
process.on("SIGUSR2", () => sendMorning().catch((e) => console.error(`[morning] ${e.message}`)));
cron.schedule(REMINDER_CRON, () => postOnce("reminder"), { timezone: TIME_ZONE });
cron.schedule(SCOREBOARD_CRON, () => postOnce("scoreboard"), { timezone: TIME_ZONE });

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
