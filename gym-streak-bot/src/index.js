// Haste, the gym streak bot: runs as a spare WhatsApp number inside one group.
import makeWASocket, {
  Browsers,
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

import * as store from "./store.js";
import { computeStreak, daysThisWeek, MILESTONES, TIME_ZONE, today } from "./streak.js";
import * as say from "./motivate.js";
import { addressed, parseIntent, BOT_NAME } from "./intent.js";

const REMINDER_CRON = process.env.REMINDER_CRON || "0 21 * * *"; // 9 PM daily
const SCOREBOARD_CRON = process.env.SCOREBOARD_CRON || "0 20 * * 0"; // Sunday 8 PM

const INTRO = `👋 Hey gang, I'm *${BOT_NAME}*, this group's gym buddy.

My job: keep score of who hits the gym, guard your streaks 🔥 and nag you (lovingly) when you don't.

*Quick tour.* Just talk to me by name:
✅ "${BOT_NAME}, did legs today" → logs your gym day + what you trained
😴 "${BOT_NAME}, rest day today" → I'll tell you if your streak is safe
📈 "${BOT_NAME}, my streak" → your streak, best streak and total days
📊 "${BOT_NAME}, who's winning?" → this week's scoreboard
↩️ "${BOT_NAME}, undo" → removes today's check-in

*The rules*
• Every gym day = +1 to your streak
• 1 free miss per week (Mon to Sun). Miss 2 and the streak goes back to 0
• 9 PM: I tag anyone who hasn't checked in 👀
• Sunday 8 PM: weekly scoreboard, the winner gets the 👑

First one to check in today sets the tone 💪`;

const HELP = `🏋️ Talk to me by name:
• "${BOT_NAME}, did legs today" - check in
• "${BOT_NAME}, rest day" - is my streak safe?
• "${BOT_NAME}, my streak" - your numbers
• "${BOT_NAME}, who's winning?" - scoreboard
• "${BOT_NAME}, undo" - remove today's check-in
• "${BOT_NAME}, introduce yourself" - the full tour`;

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
  const day = today();

  const body = addressed(text, { mentioned: mentionsBot(msg) });
  if (body === null) return; // not talking to the bot
  const intent = parseIntent(body);
  const person = store.member(id, name);

  switch (intent.kind) {
    case "intro":
      await send(INTRO);
      return;
    case "help":
      await send(HELP, { quoted: msg });
      return;
    case "checkin": {
      const note = intent.note;
      if (!store.checkIn(id, day, note)) {
        await send(`Already logged today, ${person.name} ✅${note ? ` (noted: ${note})` : ""}`, { quoted: msg });
        return;
      }
      const s = computeStreak(store.gymDays(id), day);
      if (s.current === 1) store.resetMilestones(id);
      const hit = MILESTONES.includes(s.current) && store.markMilestone(id, s.current);
      const reply = hit
        ? await say.milestoneReply({ name: person.name, streak: s.current })
        : await say.checkInReply({ name: person.name, streak: s.current, longest: s.longest, note });
      await send(reply, { quoted: msg });
      return;
    }
    case "missed": {
      const days = store.gymDays(id);
      if (days.includes(day)) {
        await send(`You're already checked in today, ${person.name} ✅ Say "${BOT_NAME}, undo" if that was a mistake.`, { quoted: msg });
        return;
      }
      const s = computeStreak(days, day);
      let reply;
      if (s.current === 0) reply = `😴 Noted, ${person.name}. No streak to protect yet, so tomorrow's a fresh start 💪`;
      else if (!s.freeDayUsedThisWeek)
        reply = `😴 Rest day noted, ${person.name}. That's your free day for this week, so your ${s.current}-day streak 🔥 is safe.`;
      else
        reply = `⚠️ Careful, ${person.name}: you've already used this week's free day. Missing today resets your ${s.current}-day streak. Still time to sneak in a session 👀`;
      await send(reply, { quoted: msg });
      return;
    }
    case "undo": {
      const removed = store.undoCheckIn(id, day);
      await send(removed ? `↩️ Removed today's check-in for ${person.name}.` : `Nothing to undo today, ${person.name}.`, { quoted: msg });
      return;
    }
    case "stats": {
      const days = store.gymDays(id);
      const s = computeStreak(days, day);
      const done = days.includes(day) ? "✅ checked in" : "⏳ not yet";
      await send(
        `📈 *${person.name}*\nCurrent streak: ${s.current} 🔥\nLongest streak: ${s.longest}\nTotal gym days: ${s.total}\nThis week: ${daysThisWeek(days, day)}\nToday: ${done}\nFree day this week: ${s.freeDayUsedThisWeek ? "used" : "still available"}`,
        { quoted: msg },
      );
      return;
    }
    case "board":
      await postScoreboard({ quoted: msg });
      return;
    default:
      await send(`I didn't catch that 🤔 Try "${BOT_NAME}, did legs today", "${BOT_NAME}, rest day" or "${BOT_NAME}, help".`, { quoted: msg });
  }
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

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return; // skip old messages synced on connect
    for (const msg of messages) {
      try {
        await handleMessage(msg);
      } catch (err) {
        console.error(`[message] ${err.stack || err.message}`);
      }
    }
  });
}

cron.schedule(REMINDER_CRON, () => sendReminder().catch((e) => console.error(`[reminder] ${e.message}`)), {
  timezone: TIME_ZONE,
});
cron.schedule(SCOREBOARD_CRON, () => postScoreboard().catch((e) => console.error(`[scoreboard] ${e.message}`)), {
  timezone: TIME_ZONE,
});

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
