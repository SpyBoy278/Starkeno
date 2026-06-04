// Draw scheduler: produces a new draw every DRAW_INTERVAL_SEC, settles all open tickets.
const crypto = require('crypto');
const db = require('./db');
const { generateDraw } = require('./rng');
const { pickMultiplier } = require('./keno');

let timer = null;

function getCurrentDraw() {
  return db.prepare(`SELECT * FROM draws ORDER BY id DESC LIMIT 1`).get();
}

function createDraw() {
  const serverSeed = crypto.randomBytes(32).toString('hex');
  const clientSeed = crypto.randomBytes(16).toString('hex');
  const nonce = (db.prepare(`SELECT IFNULL(MAX(nonce), 0) + 1 AS n FROM draws`).get()).n;
  const draw = generateDraw({ serverSeed, clientSeed, nonce });
  const info = db.prepare(`
    INSERT INTO draws (drawn_at, numbers, server_seed, client_seed, nonce)
    VALUES (?, ?, ?, ?, ?)
  `).run(Date.now() + (parseInt(process.env.DRAW_INTERVAL_SEC || '180', 10) * 1000), JSON.stringify(draw.numbers), draw.serverSeed, draw.clientSeed, draw.nonce);
  return { id: info.lastInsertRowid, ...draw, drawn_at: Date.now() + parseInt(process.env.DRAW_INTERVAL_SEC || '180', 10) * 1000 };
}

function settleOpenTickets(draw) {
  const set = new Set(draw.numbers);
  const open = db.prepare(`SELECT * FROM tickets WHERE draw_id = ? AND status = 'waiting'`).all(draw.id);
  const updTicket = db.prepare(`UPDATE tickets SET matches = ?, payout = ?, status = 'settled' WHERE id = ?`);
  const updUser = db.prepare(`UPDATE users SET balance = balance + ? WHERE telegram_id = ?`);

  const tx = db.transaction((rows) => {
    for (const t of rows) {
      const picks = JSON.parse(t.picks);
      const matches = picks.reduce((acc, n) => acc + (set.has(n) ? 1 : 0), 0);
      const mult = pickMultiplier(picks.length, matches);
      const payout = Math.floor(t.bet * mult);
      updTicket.run(matches, payout, t.id);
      if (payout > 0) updUser.run(payout, t.user_id);
    }
  });
  tx(open);
  return open.length;
}

function tick() {
  const cur = getCurrentDraw();
  const intervalMs = parseInt(process.env.DRAW_INTERVAL_SEC || '180', 10) * 1000;
  if (!cur || cur.drawn_at <= Date.now()) {
    if (cur) {
      // Time to settle + create next
      const fullDraw = { ...cur, numbers: JSON.parse(cur.numbers) };
      const settled = settleOpenTickets(fullDraw);
      console.log(`[draw] settled ${settled} tickets for draw #${cur.id}`);
    }
    const next = createDraw();
    console.log(`[draw] new draw #${next.id}, settles at ${new Date(next.drawn_at).toISOString()}`);
  }
}

function start() {
  if (timer) return;
  // Ensure at least one draw exists
  if (!getCurrentDraw()) {
    const d = createDraw();
    console.log(`[draw] seeded initial draw #${d.id}`);
  }
  // Tick every 1s to check for due draws
  timer = setInterval(tick, 1000);
  console.log(`[draw] engine running, interval=${process.env.DRAW_INTERVAL_SEC || 180}s`);
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { start, stop, getCurrentDraw, createDraw, settleOpenTickets, tick };
