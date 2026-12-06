// Settings. For a PUBLIC repo, secrets are NOT stored here: set them as Environment variables in Koyeb.
// For running on your own computer you may create a file config.local.js (never upload it) with the same keys.
let local = {};
try { local = require('./config.local'); } catch (e) {}
const get = (k, d) => (process.env[k] !== undefined && process.env[k] !== '' ? process.env[k] : (local[k] !== undefined ? local[k] : d));

const cfg = {
  PORT: get('PORT', 3000),
  MONGO_URI: get('MONGO_URI', ''),                 // required (Koyeb env variable)
  DB_NAME: get('DB_NAME', 'lowband_call'),
  JWT_SECRET: get('JWT_SECRET', ''),               // required: any long random text (Koyeb env variable)
  RING_TIMEOUT_SEC: Number(get('RING_TIMEOUT_SEC', 45)),   // unanswered calls become "missed". 0 = ring forever. Connected calls have NO time limit.
  ICE_SERVERS: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }]
};
// Optional TURN server (recommended for weak mobile networks): set TURN_URL, TURN_USER, TURN_PASS env variables
if (get('TURN_URL', '')) cfg.ICE_SERVERS.push({ urls: get('TURN_URL', '').split(',').map(s => s.trim()), username: get('TURN_USER', ''), credential: get('TURN_PASS', '') });

if (!cfg.MONGO_URI || !cfg.JWT_SECRET) {
  console.error('Missing MONGO_URI or JWT_SECRET. Set them as environment variables (Koyeb: Environment variables section).');
  process.exit(1);
}
module.exports = cfg;
