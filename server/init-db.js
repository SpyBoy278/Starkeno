// One-shot DB init script. Auto-runs on first require('./db'), but useful for ops.
require('./db');
console.log('[init-db] schema ensured');
process.exit(0);
