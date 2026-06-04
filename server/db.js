// SQLite + schema
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATA_DIR = path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, 'casino.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  telegram_id   INTEGER PRIMARY KEY,
  first_name    TEXT,
  last_name     TEXT,
  username      TEXT,
  photo_url     TEXT,
  balance       INTEGER NOT NULL DEFAULT 0,
  last_bonus_at INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS draws (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  drawn_at     INTEGER NOT NULL,
  numbers      TEXT NOT NULL,        -- JSON array of 20 ints
  server_seed  TEXT NOT NULL,
  client_seed  TEXT NOT NULL,
  nonce        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_draws_drawn_at ON draws(drawn_at);

CREATE TABLE IF NOT EXISTS tickets (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL,
  draw_id      INTEGER NOT NULL,
  picks        TEXT NOT NULL,        -- JSON array 1..10 ints
  bet          INTEGER NOT NULL,
  matches      INTEGER NOT NULL DEFAULT 0,
  payout       INTEGER NOT NULL DEFAULT 0,
  status       TEXT NOT NULL DEFAULT 'waiting', -- waiting | settled
  created_at   INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(telegram_id),
  FOREIGN KEY (draw_id) REFERENCES draws(id)
);
CREATE INDEX IF NOT EXISTS idx_tickets_user ON tickets(user_id);
CREATE INDEX IF NOT EXISTS idx_tickets_draw ON tickets(draw_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
`);

module.exports = db;
