// Telegram initData validation (HMAC-SHA256) + dev fallback.
const crypto = require('crypto');

function parseInitData(initData) {
  const params = new URLSearchParams(initData);
  const data = {};
  for (const [k, v] of params.entries()) data[k] = v;
  return data;
}

function verifyTelegramInitData(initData, botToken) {
  if (!initData || !botToken) return null;
  const data = parseInitData(initData);
  const hash = data.hash;
  if (!hash) return null;

  const checkString = Object.keys(data)
    .filter((k) => k !== 'hash')
    .sort()
    .map((k) => `${k}=${data[k]}`)
    .join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();

  const computed = crypto
    .createHmac('sha256', secretKey)
    .update(checkString)
    .digest('hex');

  if (computed !== hash) return null;

  try {
    const user = JSON.parse(data.user || '{}');
    if (!user || !user.id) return null;
    return {
      telegram_id: user.id,
      first_name: user.first_name || '',
      last_name: user.last_name || '',
      username: user.username || '',
      photo_url: user.photo_url || '',
      auth_date: parseInt(data.auth_date || '0', 10),
    };
  } catch {
    return null;
  }
}

// Express middleware: read X-Telegram-Init-Data (or body.initData), attach req.tgUser.
function authMiddleware({ devAuth = false } = {}) {
  return (req, res, next) => {
    const initData = req.header('X-Telegram-Init-Data') || req.body?.initData || req.query?.initData;
    const botToken = process.env.BOT_TOKEN;
    let user = null;

    if (initData && botToken && botToken !== 'YOUR_BOT_TOKEN_HERE') {
      user = verifyTelegramInitData(initData, botToken);
      if (!user) return res.status(401).json({ error: 'invalid initData' });
    } else if (devAuth) {
      // Dev fallback: use headers or random id
      const devId = parseInt(req.header('X-Dev-User-Id') || '0', 10) || Math.floor(Math.random() * 1e9);
      user = {
        telegram_id: devId,
        first_name: req.header('X-Dev-First-Name') || 'Player',
        last_name: '',
        username: req.header('X-Dev-Username') || `dev${devId}`,
        photo_url: '',
        auth_date: Math.floor(Date.now() / 1000),
      };
    } else {
      return res.status(401).json({ error: 'no initData and DEV_AUTH off' });
    }

    // Check auth_date is recent (within 1 day)
    const now = Math.floor(Date.now() / 1000);
    if (user.auth_date && Math.abs(now - user.auth_date) > 86400) {
      return res.status(401).json({ error: 'initData expired' });
    }

    req.tgUser = user;
    next();
  };
}

module.exports = { verifyTelegramInitData, authMiddleware };
