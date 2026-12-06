// All settings live here (no .env needed). Keep this repo PRIVATE.
module.exports = {
  PORT: process.env.PORT || 3000,
  MONGO_URI: 'mongodb+srv://rjdev:rjdev1539A@cluster0.3zbu7rz.mongodb.net/',
  DB_NAME: 'lowband_call',
  JWT_SECRET: '571f46cf488b373f4c453cb3bf072d19368200e3a157294ad419c5873829795d',
  RING_TIMEOUT_SEC: 45,   // unanswered calls become "missed" after this. 0 = ring forever. Connected calls have NO time limit.
  ICE_SERVERS: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }
    // Add your TURN server here (strongly recommended for weak mobile networks):
    // { urls: ['turn:YOUR_HOST:3478', 'turns:YOUR_HOST:5349'], username: 'user', credential: 'pass' }
  ]
};
