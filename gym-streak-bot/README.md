# Haste, the Gym Streak Bot

A WhatsApp bot named **Haste** for a small group of gym friends. It runs as its own (spare) WhatsApp number inside the group.

## What it does

- **Talk to it by name:** it only reacts to messages that say *Haste* (or *Hastee*, or @-tag it), in plain words:
  - `Haste, did legs today` checks you in and notes what you trained
  - `Haste, I missed the gym today` / `Haste, rest day` tells you whether your streak is safe
  - `Haste, my streak`, `Haste, who's winning?`, `Haste, undo`, `Haste, help`
  - `Haste, introduce yourself` posts a tour of how it works
- **Streaks:** every gym day adds 1. Everyone gets **one free missed day per week** (Mon-Sun); a second miss resets the streak.
- **9 PM reminder:** tags only the people who haven't checked in yet.
- **Sunday 8 PM scoreboard:** gym days this week, with a 👑 for the winner.
- **Milestones:** celebrations at 7, 14, 21, 30, 50, 100... days.
- **AI messages:** replies are written by Claude so they stay fresh. If Claude isn't set up, built-in messages are used.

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

The bot must stay running to reply and send reminders. Login lives in `auth/`, group data in `data/db.json`; both stay on your machine and are git-ignored.

## Notes

- Uses [Baileys](https://github.com/WhiskeySockets/Baileys), an unofficial WhatsApp Web library. WhatsApp could ban a number that uses it; that risk is low for a small private group, and only the spare number is affected.
- AI model: `claude-opus-5-6` (change with `CLAUDE_MODEL`).
- Tests: `npm test`
