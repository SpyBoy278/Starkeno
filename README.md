# Fast Keno — Telegram Mini App (MVP)

A Fast Keno-style mini app for Telegram with **virtual StarCoins** only. No real money, no real
gambling — just a fun, demo-ready casino game you can show to investors, run as a community bot,
or use as a learning project.

> ⚠️ **Heads up:** Real-money gambling is heavily regulated and banned in many jurisdictions.
> This project is for educational / demo purposes with virtual currency. Do **not** ship a real-money
> version without proper licensing and legal review.

## What's inside

- 🎯 Classic 80/20 Keno — pick 1–10 numbers, 20 drawn every round
- ⚡ Fast draws (configurable interval, default 3 minutes)
- 🪙 Virtual StarCoins economy: 1,000 starting balance, 500 daily bonus
- 🔐 Telegram WebApp `initData` HMAC verification (with dev-mode fallback)
- 🎲 Provably-fair-ish RNG: HMAC-SHA256 with server seed + client seed + nonce
- 📱 Mobile-first neon UI that fits the Fast Keno vibe
- 📊 Game / History / Results / Stats tabs, live countdown, payout table

## Stack

- **Backend:** Node.js + Express + better-sqlite3
- **Frontend:** Vanilla HTML/CSS/JS, Telegram WebApp SDK
- **Storage:** SQLite (file-based, zero config)

## Run it

```bash
# 1. install deps
cd starcoin-casino
npm install

# 2. copy env
cp .env.example .env
# (DEV_AUTH=true by default — accepts any user, no Telegram required)

# 3. start
npm start
# → http://localhost:3000
```

Open it in a browser to test in dev mode. The frontend will generate a random dev user ID stored
in localStorage.

## Hook it up to Telegram

1. Talk to [@BotFather](https://t.me/BotFather) on Telegram → `/newbot` → grab the token
2. Set `BOT_TOKEN` in `.env` and turn `DEV_AUTH=false`
3. Set `PUBLIC_URL` to your deployed HTTPS URL (Telegram requires HTTPS)
4. Deploy to any Node host (Railway, Render, Fly.io, your VPS)
5. In BotFather, set the menu button / a `/start` command that opens your mini app URL
6. Test inside the Telegram app — it will send `X-Telegram-Init-Data` automatically

## API quick ref

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/me` | Get/create user, current draw, payout table |
| POST | `/api/bonus` | Claim daily bonus (24h cooldown) |
| POST | `/api/bet` | Place a ticket — `{ picks: [1..80], bet: int }` |
| GET | `/api/draw/current` | Current draw info |
| GET | `/api/draw/history?limit=20` | Past draws |
| GET | `/api/tickets?status=&limit=` | My tickets |
| GET | `/api/feed?limit=30` | Global recent tickets |
| GET | `/api/leaderboard?limit=20` | Top balances |

All routes require either a valid Telegram `X-Telegram-Init-Data` header, or dev-mode headers
(`X-Dev-User-Id`).

## Tuning

- `STARTING_BALANCE` — new user coins
- `DAILY_BONUS` — coins per 24h claim
- `DRAW_INTERVAL_SEC` — seconds between draws (180 = 3 min, 60 = 1 min, 30 = fast)
- Payout tables live in `server/keno.js` — adjust to change RTP / volatility

## Project layout

```
starcoin-casino/
├── server/
│   ├── auth.js        # Telegram initData validation + dev mode
│   ├── db.js          # SQLite schema
│   ├── draw-engine.js # Periodic draw creator + ticket settlement
│   ├── index.js       # Express entry
│   ├── init-db.js     # One-shot schema init
│   ├── keno.js        # Payout tables
│   ├── rng.js         # Provably-fair-ish RNG
│   └── routes.js      # All API routes
├── public/
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── data/              # SQLite db lives here (gitignored)
├── .env.example
├── .gitignore
└── package.json
```

## What's next

Some easy follow-ups when you're ready:
- [ ] Live ticket feed below the game grid (already wired, just needs UI)
- [ ] Sound effects + bigger draw animation
- [ ] Crash / Dice / Mines games using the same backend
- [ ] Refund / cancel ticket before draw closes
- [ ] Multi-bet (submit several tickets at once)
- [ ] Share result to chat via `tg.sendData`
- [ ] Admin panel to tweak RTP and bonus

Have fun, don't blow your StarCoins on a 10-spot 🎰
