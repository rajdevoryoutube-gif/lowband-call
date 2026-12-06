# Lowband Call

Low-bandwidth voice calling app: accounts, dialer, contacts, favorites, recents, call info, block list, DND, ringtones, call hold/mute/keypad, auto-reconnect. Calls have no time limit.

## Run
    npm install
    npm start

Settings (MongoDB, secrets, TURN, ring timeout) are in `config.js`. Keep the repo private.
MongoDB Atlas: Network Access must allow `0.0.0.0/0` for cloud hosting.
HTTPS is required for the microphone (any host below gives you HTTPS).
