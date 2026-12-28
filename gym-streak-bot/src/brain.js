// Haste's brain: free conversation with Claude, plus tools for the gym streaks
// and the group's memory list. Returns null when Claude isn't available, so the
// caller can fall back to the simple rules in intent.js.
import Anthropic from "@anthropic-ai/sdk";
import { BOT_NAME } from "./intent.js";

const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-6";
const AI_ENABLED = process.env.AI_MESSAGES !== "off";
const MAX_TOOL_ROUNDS = 4;

let client = null;
const getClient = () => (client ??= new Anthropic()); // ANTHROPIC_API_KEY or an `ant auth login` sign-in

// After a sign-in/credit error, don't keep trying (and slowing every reply) for a while.
let aiOffUntil = 0;

const SYSTEM = `You are ${BOT_NAME}, a member of a private WhatsApp group of a few close friends who are fitness freaks.
You are their gym buddy first: you track gym check-ins and streaks with your tools. But you are also just one of the gang:
you chat, joke, banter, answer questions, give advice, settle debates, and remember things for the group.

Personality: witty, warm, quick, a bit cheeky. Like a friend who always has a comeback.
- If someone insults or abuses you, roast them back playfully and keep it fun. Never use slurs, never go after religion,
  caste, family, looks, body shape or weight, and never get genuinely nasty. If someone seems really upset, drop the jokes and be kind.
- Gym nudges are welcome, but don't turn every reply into a gym lecture.

Language: reply in the same language AND script the person used.
- Hindi or Marathi typed in English letters ("tum kaise ho", "kasa aahes", "aaj gym nahi gaya") → reply the same way, in English letters.
- Devanagari ("तुम कैसे हो", "कसा आहेस") → reply in Devanagari.
- Mixed Hinglish → mixed Hinglish. English → English.

WhatsApp style: short. Usually 1 to 3 lines, at most 1-2 emojis. Longer only when they ask for a list or an explanation.
Use *bold* sparingly (WhatsApp formatting). No markdown headings or tables.

Tools:
- Use log_gym_checkin when the speaker says they worked out / went to the gym today (any language). Use rest_day when they say
  they missed or are skipping today. Only ever for the speaker, never on someone else's behalf. Don't log anything for
  plans ("going later"), questions, or jokes.
- Use remember when someone asks you to remember / note / save something. Split a list into separate items.
  Use forget to remove items. The current memory list is below, so answer "what do you remember" from it directly.
- Use get_stats / get_scoreboard for streak and leaderboard questions.
- Never invent streak numbers or memories: use only the tool results and the context below.
- Things you can't do yet: set timed reminders, browse the web, see photos. Say so briefly if asked.

Output only the WhatsApp message text.`;

const tool = (name, description, properties = {}) => ({
  name,
  description,
  strict: true,
  input_schema: { type: "object", properties, required: Object.keys(properties), additionalProperties: false },
});

const TOOLS = [
  tool("log_gym_checkin", "Log today's gym session for the speaker.", {
    note: { type: "string", description: "What they trained, e.g. 'legs' or 'chest, triceps'. Empty string if not said." },
  }),
  tool("rest_day", "The speaker says they missed or are skipping the gym today. Returns whether their streak is safe."),
  tool("undo_checkin", "Remove the speaker's check-in for today."),
  tool("get_stats", "Streak numbers for one group member.", {
    person: { type: "string", description: "Member's name, or empty string for the speaker." },
  }),
  tool("get_scoreboard", "This week's gym scoreboard for the whole group."),
  tool("remember", "Save things to the group's memory list.", {
    items: { type: "array", items: { type: "string" }, description: "Each thing to remember, as a short standalone line." },
  }),
  tool("forget", "Remove things from the memory list.", {
    items: {
      type: "array",
      items: { type: "string" },
      description: "Note numbers like '2', words that match the note, or 'all' to clear everything.",
    },
  }),
];

function contextBlock({ speaker, today, members, notes, history }) {
  const people = members.length
    ? members.map((m) => `- ${m.name}: streak ${m.streak}, ${m.week}/7 this week, ${m.today ? "checked in today" : "not checked in today"}`).join("\n")
    : "- (no one has checked in yet)";
  const mem = notes.length ? notes.map((n) => `#${n.n} ${n.text} (added by ${n.by})`).join("\n") : "(empty)";
  const chat = history.length ? history.map((h) => `${h.who}: ${h.text}`).join("\n") : "(nothing yet)";
  return `Today: ${today}. The person talking to you now: ${speaker}.

Group members:
${people}

Memory list:
${mem}

Recent chat with you (oldest first):
${chat}`;
}

/**
 * @param {object} args
 * @param {string} args.text       the message, as typed
 * @param {object} args.context    {speaker, today, members, notes, history}
 * @param {object} args.actions    tool name -> async (input) => result object
 * @returns {Promise<string|null>} the reply, or null to fall back to the rules
 */
export async function talk({ text, context, actions }) {
  if (!AI_ENABLED || Date.now() < aiOffUntil) return null;
  const messages = [
    { role: "user", content: `${contextBlock(context)}\n\n---\nNew message from ${context.speaker}:\n${text}` },
  ];
  let usedTools = false;
  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const res = await getClient().beta.messages.create({
        model: MODEL,
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: SYSTEM,
        tools: TOOLS,
        messages,
      });

      if (res.stop_reason === "refusal") return usedTools ? "😅 Done, but I'll keep my comments to myself on that one." : "😅 Pass. Ask me something else!";
      if (res.stop_reason === "schema_enforcement_failed") continue; // discard and ask again; run none of its tools

      if (res.stop_reason === "tool_use") {
        messages.push({ role: "assistant", content: res.content }); // keep the reply exactly as sent
        const results = [];
        for (const block of res.content) {
          if (block.type !== "tool_use") continue;
          usedTools = true;
          let result;
          try {
            result = actions[block.name] ? await actions[block.name](block.input) : { error: "unknown tool" };
          } catch (err) {
            result = { error: err.message };
          }
          results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(result) });
        }
        messages.push({ role: "user", content: results });
        continue;
      }

      const reply = res.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("")
        .trim();
      if (reply) return reply;
      // Tools already ran (e.g. a check-in was saved) but no words came back: don't let the rules run it twice.
      return usedTools ? "✅ Done!" : null;
    }
    return usedTools ? "✅ Done!" : null;
  } catch (err) {
    const status = err?.status;
    if (status === 401 || status === 403 || /credit balance|api key|authentication|credentials/i.test(err.message)) {
      aiOffUntil = Date.now() + 10 * 60 * 1000;
      console.warn(`[ai] Claude isn't set up (${err.message}). Using the simple rules for 10 minutes.`);
    } else {
      console.warn(`[ai] chat failed: ${err.message}`);
    }
    // If a tool already changed something, say so instead of letting the rules repeat it.
    return usedTools ? "✅ Done! (my brain glitched halfway, but it's saved)" : null;
  }
}
