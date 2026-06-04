// HTTP API
const express = require('express');
const db = require('./db');
const { authMiddleware } = require('./auth');
const { pickMultiplier, PAYOUTS } = require('./keno');
const drawEngine = require('./draw-engine');

const router = express.Router();

const devAuth = (process.env.DEV_AUTH || 'true') === 'true';
const STARTING_BALANCE = parseInt(process.env.STARTING_BALANCE || '1000', 10);
const DAILY_BONUS = parseInt(process.env.DAILY_BONUS || '500', 10);
const DAILY_BONUS_MS = 24 * 60 * 60 * 1000;

const auth = authMiddleware({ devAuth });

function upsertUser(u) {
  const existing = db.prepare(`SELECT * FROM users WHERE telegram_id = ?`).get(u.telegram_id);
  if (!existing) {
    db.prepare(`
      INSERT INTO users (telegram_id, first_name, last_name, username, photo_url, balance, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      u.telegram_id, u.first_name, u.last_name, u.username, u.photo_url,
      STARTING_BALANCE, Date.now()
    );
  } else {
    db.prepare(`
      UPDATE users SET first_name = ?, last_name = ?, username = ?, photo_url = ?
      WHERE telegram_id = ?
    `).run(u.first_name, u.last_name, u.username, u.photo_url, u.telegram_id);
  }
  return db.prepare(`SELECT * FROM users WHERE telegram_id = ?`).get(u.telegram_id);
}

function publicUser(u) {
  return {
    telegram_id: u.telegram_id,
    first_name: u.first_name,
    username: u.username,
    photo_url: u.photo_url,
    balance: u.balance,
  };
}

// GET /api/me — auth + create user + return profile + current draw
router.get('/me', auth, (req, res) => {
  const user = upsertUser(req.tgUser);
  const draw = drawEngine.getCurrentDraw();
  res.json({
    user: publicUser(user),
    draw: draw ? {
      id: draw.id,
      numbers: JSON.parse(draw.numbers),
      drawn_at: draw.drawn_at,
      nonce: draw.nonce,
      server_seed_hash: require('crypto').createHash('sha256').update(draw.server_seed).digest('hex'),
    } : null,
    economy: { starting_balance: STARTING_BALANCE, daily_bonus: DAILY_BONUS },
    payouts: PAYOUTS,
  });
});

// POST /api/bonus — claim daily bonus
router.post('/bonus', auth, (req, res) => {
  const user = upsertUser(req.tgUser);
  const now = Date.now();
  if (now - (user.last_bonus_at || 0) < DAILY_BONUS_MS) {
    const remain = DAILY_BONUS_MS - (now - user.last_bonus_at);
    return res.status(400).json({ error: 'already_claimed', remaining_ms: remain });
  }
  db.prepare(`UPDATE users SET balance = balance + ?, last_bonus_at = ? WHERE telegram_id = ?`)
    .run(DAILY_BONUS, now, user.telegram_id);
  const fresh = db.prepare(`SELECT * FROM users WHERE telegram_id = ?`).get(user.telegram_id);
  res.json({ user: publicUser(fresh), bonus: DAILY_BONUS });
});

// POST /api/bet — place a ticket on the current draw
// body: { picks: [n1..nN], bet: int, initData }
router.post('/bet', auth, (req, res) => {
  const user = upsertUser(req.tgUser);
  const draw = drawEngine.getCurrentDraw();
  if (!draw) return res.status(500).json({ error: 'no_active_draw' });

  const { picks, bet } = req.body || {};
  if (!Array.isArray(picks)) return res.status(400).json({ error: 'picks_must_be_array' });
  if (picks.length < 1 || picks.length > 10) return res.status(400).json({ error: 'picks_out_of_range' });
  const set = new Set(picks);
  if (set.size !== picks.length) return res.status(400).json({ error: 'picks_duplicates' });
  for (const p of picks) {
    if (!Number.isInteger(p) || p < 1 || p > 80) return res.status(400).json({ error: 'pick_out_of_range_1_80' });
  }
  if (!Number.isInteger(bet) || bet < 1 || bet > user.balance) {
    return res.status(400).json({ error: 'invalid_bet', balance: user.balance });
  }

  // Deduct bet
  db.prepare(`UPDATE users SET balance = balance - ? WHERE telegram_id = ?`).run(bet, user.telegram_id);

  const info = db.prepare(`
    INSERT INTO tickets (user_id, draw_id, picks, bet, status, created_at)
    VALUES (?, ?, ?, ?, 'waiting', ?)
  `).run(user.telegram_id, draw.id, JSON.stringify([...picks].sort((a, b) => a - b)), bet, Date.now());

  const fresh = db.prepare(`SELECT * FROM users WHERE telegram_id = ?`).get(user.telegram_id);
  res.json({
    ticket: { id: info.lastInsertRowid, draw_id: draw.id, picks, bet, status: 'waiting' },
    user: publicUser(fresh),
  });
});

// GET /api/draw/current
router.get('/draw/current', auth, (req, res) => {
  const draw = drawEngine.getCurrentDraw();
  if (!draw) return res.json({ draw: null });
  res.json({
    draw: {
      id: draw.id,
      numbers: JSON.parse(draw.numbers),
      drawn_at: draw.drawn_at,
      nonce: draw.nonce,
      server_seed_hash: require('crypto').createHash('sha256').update(draw.server_seed).digest('hex'),
    },
  });
});

// GET /api/draw/history?limit=20
router.get('/draw/history', auth, (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '20', 10), 100);
  const rows = db.prepare(`SELECT * FROM draws ORDER BY id DESC LIMIT ?`).all(limit);
  res.json({
    draws: rows.map((d) => ({
      id: d.id,
      drawn_at: d.drawn_at,
      numbers: JSON.parse(d.numbers),
      nonce: d.nonce,
    })),
  });
});

// GET /api/tickets?status=waiting|settled&limit=50
router.get('/tickets', auth, (req, res) => {
  const user = upsertUser(req.tgUser);
  const status = req.query.status;
  const limit = Math.min(parseInt(req.query.limit || '50', 10), 200);
  let rows;
  if (status) {
    rows = db.prepare(`SELECT * FROM tickets WHERE user_id = ? AND status = ? ORDER BY id DESC LIMIT ?`)
      .all(user.telegram_id, status, limit);
  } else {
    rows = db.prepare(`SELECT * FROM tickets WHERE user_id = ? ORDER BY id DESC LIMIT ?`)
      .all(user.telegram_id, limit);
  }
  res.json({
    tickets: rows.map((t) => ({
      id: t.id,
      draw_id: t.draw_id,
      picks: JSON.parse(t.picks),
      bet: t.bet,
      matches: t.matches,
      payout: t.payout,
      status: t.status,
      created_at: t.created_at,
    })),
  });
});

// GET /api/feed — public feed of recent tickets across all users (for the live list)
router.get('/feed', auth, (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '30', 10), 100);
  const rows = db.prepare(`
    SELECT t.id, t.user_id, t.picks, t.bet, t.status, t.matches, t.payout, t.created_at, t.draw_id,
           u.first_name, u.username
    FROM tickets t
    JOIN users u ON u.telegram_id = t.user_id
    ORDER BY t.id DESC LIMIT ?
  `).all(limit);
  res.json({
    feed: rows.map((r) => ({
      id: r.id,
      user_id: r.user_id,
      first_name: r.first_name,
      username: r.username,
      picks: JSON.parse(r.picks),
      bet: r.bet,
      status: r.status,
      matches: r.matches,
      payout: r.payout,
      created_at: r.created_at,
      draw_id: r.draw_id,
    })),
  });
});

// GET /api/leaderboard?limit=20
router.get('/leaderboard', auth, (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '20', 10), 100);
  const rows = db.prepare(`
    SELECT telegram_id, first_name, username, photo_url, balance
    FROM users ORDER BY balance DESC LIMIT ?
  `).all(limit);
  res.json({ leaderboard: rows });
});

module.exports = router;
