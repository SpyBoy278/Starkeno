// Provably-fair-ish RNG: HMAC-style server_seed + client_seed + nonce -> 20 unique numbers from 1..80
const crypto = require('crypto');

function hmacHex(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest('hex');
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

// Draw 20 unique numbers in 1..80 from a seed buffer (hex string of any length).
function drawNumbersFromHex(hex) {
  // Walk the hex in 5-hex (20-bit) chunks until we collect 20 unique numbers.
  const seen = new Set();
  const out = [];
  let i = 0;
  while (out.length < 20 && i + 5 <= hex.length) {
    const chunk = parseInt(hex.slice(i, i + 5), 16); // 0..1048575
    const n = (chunk % 80) + 1; // 1..80
    if (!seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
    i += 5;
  }
  // Extremely unlikely fallback: rehash with counter
  let extra = 1;
  while (out.length < 20) {
    const more = sha256Hex(hex + ':' + extra++);
    for (let j = 0; j + 5 <= more.length && out.length < 20; j += 5) {
      const n = (parseInt(more.slice(j, j + 5), 16) % 80) + 1;
      if (!seen.has(n)) { seen.add(n); out.push(n); }
    }
  }
  return out.sort((a, b) => a - b);
}

function generateDraw({ serverSeed, clientSeed, nonce }) {
  const hex = hmacHex(serverSeed, `${clientSeed}:${nonce}`);
  const numbers = drawNumbersFromHex(hex);
  return { serverSeed, clientSeed, nonce, numbers, hash: sha256Hex(serverSeed) };
}

module.exports = { generateDraw, sha256Hex, hmacHex };
