// Keno payout tables.
// Tuned for a fun demo feel: ~88-92% RTP. NOT real-money math — this is for entertainment.
const PAYOUTS = {
  1: { 0: 0,    1: 3.5 },
  2: { 0: 0,    1: 1,   2: 9 },
  3: { 0: 0,    1: 0.5, 2: 3,  3: 24 },
  4: { 0: 0,    1: 0.5, 2: 1.5, 3: 5,   4: 50 },
  5: { 0: 0,    1: 0.3, 2: 1,  3: 4,   4: 15,  5: 150 },
  6: { 0: 0,    1: 0.3, 2: 0.7, 3: 2,  4: 6,  5: 30,  6: 400 },
  7: { 0: 0,    1: 0.3, 2: 0.7, 3: 1.5,  4: 4,  5: 14,  6: 80,  7: 1200 },
  8: { 0: 0,    1: 0.2, 2: 0.5, 3: 1,  4: 3,  5: 7,  6: 30,  7: 200,  8: 2000 },
  9: { 0: 0,    1: 0.2, 2: 0.5, 3: 1,  4: 2,  5: 5,  6: 15,  7: 75,  8: 500,  9: 4000 },
  10: { 0: 0.2, 1: 0.2, 2: 0.5, 3: 0.7, 4: 1,  5: 4, 6: 12, 7: 50,  8: 250, 9: 1500, 10: 8000 },
};

function pickMultiplier(numPicks, matches) {
  const table = PAYOUTS[numPicks];
  if (!table) return 0;
  return table[matches] || 0;
}

module.exports = { PAYOUTS, pickMultiplier };
