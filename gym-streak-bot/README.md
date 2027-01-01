# Haste, the Gym Streak Bot

A WhatsApp bot named **Haste** for a small group of gym friends. It runs as its own (spare) WhatsApp number inside the group.

## What it does

- **Talk to it by name:** it only reacts to messages that say *Haste* (or *Hastee*, or @-tag it), in plain words:
  - `Haste, did legs today` checks you in and notes what you trained
  - `Haste, I missed the gym today` / `Haste, rest day` tells you whether your streak is safe
  - `Haste, my streak`, `Haste, who's winning?`, `Haste, undo`, `Haste, help`
  - `Haste, introduce yourself` posts a tour of how it works
  - `Haste, remember ...` / `what do you remember?` / `forget 2` keeps a shared list
  - small talk, jokes, motivation and comebacks in English, Hinglish or Marathi (typed in English letters)
- **Memes, GIFs, stickers:** send a photo with the caption `Haste meme: top | bottom`, `Haste gif` or `Haste sticker` (or reply to a photo with it). Made on your computer with sharp and ffmpeg (`brew install ffmpeg`).
- **Streaks:** every gym day adds 1. Everyone gets **one free missed day per week** (Mon-Sun); a second miss resets the streak.
- **9 PM reminder:** tags only the people who haven't checked in yet.
- **Sunday 8 PM scoreboard:** gym days this week, with a 👑 for the winner.
- **Milestones:** celebrations at 7, 14, 21, 30, 50, 100... days.
- **Free by default:** everything above runs on built-in rules. Optional: remove `AI_MESSAGES=off` and sign in to Claude (paid API) for free-form conversation.

## Setup

Needs Node.js 20+ and a spare WhatsApp number (the WhatsApp Business app on your own phone works).

```bash
npm install
npm start
```

1. A QR code appears in the terminal. On the **spare phone**: WhatsApp → Settings → Linked devices → Link a device → scan it.
   (Or put `PAIR_NUMBER=<number with country code>` in `.env` to get an 8-character code instead.)
2. Add the spare number to your gym group.
3. In the group, type `!setup`. The bot replies with the rules.

AI messages (optional): `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`

The bot must stay running to reply and send reminders. A closed laptop lid puts the Mac to sleep, and Haste with it. When it reconnects it answers messages from the last 24 hours and sends a missed post if it is still the right part of the day. Login lives in `auth/`, group data in `data/db.json`; both stay on your machine and are git-ignored.

## Notes

- Uses [Baileys](https://github.com/WhiskeySockets/Baileys), an unofficial WhatsApp Web library. WhatsApp could ban a number that uses it; that risk is low for a small private group, and only the spare number is affected.
- AI model: `claude-opus-5-6` (change with `CLAUDE_MODEL`).
- Tests: `npm test`

## Keep it running on a Mac

A LaunchAgent (`~/Library/LaunchAgents/com.anand.haste.plist`) starts Haste at login, restarts it if it stops, and wraps it in `caffeinate -is` so the Mac doesn't idle-sleep. Logs go to `logs/haste.log`.

```bash
launchctl kickstart -k gui/$(id -u)/com.anand.haste            # restart (after changing code)
launchctl bootout gui/$(id -u)/com.anand.haste                 # stop
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.anand.haste.plist   # start again
```
