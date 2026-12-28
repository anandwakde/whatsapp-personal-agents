// Writes the bot's replies. Uses Claude for fresh, funny messages when it can;
// falls back to built-in lines if Claude isn't set up or a call fails.
import Anthropic from "@anthropic-ai/sdk";

const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-6";
const AI_ENABLED = process.env.AI_MESSAGES !== "off";

let client = null;
function getClient() {
  if (!client) client = new Anthropic(); // reads ANTHROPIC_API_KEY or an `ant auth login` sign-in
  return client;
}

const SYSTEM = `You write short WhatsApp messages for a private gym group of three close friends who are fitness freaks.
You are their gym-streak bot. Tone: warm, hype, funny, a little cheeky; friendly teasing is fine, never mean, never about body shape or weight.
Rules:
- 1 to 3 short lines. WhatsApp style. 1-2 emojis at most.
- Use the names and numbers you are given exactly; never invent stats.
- Mix Hinglish in naturally only if it fits; mostly English.
- Output only the message text, nothing else.`;

async function ai(prompt) {
  if (!AI_ENABLED) return null;
  try {
    const res = await getClient().beta.messages.create({
      model: MODEL,
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: SYSTEM,
      messages: [{ role: "user", content: prompt }],
    });
    if (res.stop_reason === "refusal") return null;
    const text = res.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    return text || null;
  } catch (err) {
    console.warn(`[ai] falling back to built-in message: ${err.message}`);
    return null;
  }
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

export async function checkInReply({ name, streak, note, longest }) {
  const fallback = pick([
    `✅ ${name}, day ${streak} 🔥`,
    `✅ Logged! ${name} is on a ${streak}-day streak 💪`,
    `✅ ${name} showed up again. Streak: ${streak} 🔥`,
  ]);
  const extra = note ? ` Workout: ${note}.` : "";
  const msg = await ai(
    `${name} just checked in at the gym.${extra} Current streak: ${streak} days. Their longest ever: ${longest}. ` +
      `Write the check-in reply. It must contain "✅" and "day ${streak}".`,
  );
  return msg || fallback;
}

export async function milestoneReply({ name, streak }) {
  const fallback = `🏆 ${name} just hit a ${streak}-day streak! Absolute machine. Who's catching up?`;
  const msg = await ai(
    `${name} just hit a ${streak}-day gym streak milestone. Write a big celebration that also challenges the other two to keep up.`,
  );
  return msg || fallback;
}

export async function reminderMessage(people) {
  const names = people.map((p) => `@${p.handle}`).join(" ");
  const fallback = pick([
    `👀 ${names} the gym is still open. Don't let the streak die today!`,
    `⏰ Reminder: ${names} haven't checked in yet. Go go go 💪 Tell me "Haste, done" when you're back.`,
  ]);
  const msg = await ai(
    `It's evening and these people haven't been to the gym today: ${people
      .map((p) => `${p.name} (streak ${p.streak} days, mention as @${p.handle})`)
      .join("; ")}. ` +
      `Write a reminder nudging them to go. You MUST include each mention exactly as written (${names}).`,
  );
  // Only use the AI text if it kept every mention, so the tags still notify people.
  if (msg && people.every((p) => msg.includes(`@${p.handle}`))) return msg;
  return fallback;
}

export async function weeklyIntro(rows) {
  const summary = rows.map((r) => `${r.name}: ${r.week} gym days this week, streak ${r.streak}`).join("; ");
  const msg = await ai(
    `It's Sunday evening. This week's results: ${summary}. Write a 1-2 line intro for the weekly scoreboard: crown the winner, gently roast the last place.`,
  );
  return msg || "📊 Weekly scoreboard is in!";
}

/** Built-in replies for chit-chat when Claude isn't set up. */
export function banter(name) {
  return pick([
    `Haha ${name}, my big brain is offline right now 🧠💤 For now I can do: "Haste, did legs today", "Haste, rest day", "Haste, my streak", "Haste, remember ..."`,
    `${name}, I'd love to chat but my smart mode is switched off 😅 I can still log your gym day, guard your streak and remember things.`,
    `Bold of you to talk to me while my AI is asleep, ${name} 😏 Try "Haste, help".`,
  ]);
}
