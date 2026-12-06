# Deploy on Koyeb WITHOUT the GitHub app (public repo + environment variables)

Why: Koyeb can import any PUBLIC GitHub repo by URL, no GitHub app needed.
Because the repo is public, the database password is NOT in the code. You type it into Koyeb instead.

## 1. Change your MongoDB password first
The old password was shared in a chat and stored in the old private repo, so treat it as leaked.
Atlas -> Database Access -> your user -> Edit -> set a new password.
If the password has special characters (@ : / ? # %), use only letters and numbers to avoid URL problems.
New connection string looks like: mongodb+srv://rjdev:NEWPASSWORD@cluster0.3zbu7rz.mongodb.net/
Atlas -> Network Access -> Allow access from anywhere (0.0.0.0/0).

## 2. Make a NEW public GitHub repo (new, so the old password is not in its history)
Do NOT make the old lowband-call repo public: its history still contains the old password.
1. github.com -> New repository -> name: lowband-call-app -> Public -> Create.
2. Extract this zip on the phone, then Add file -> Upload files and upload: server.js, config.js, package.json, Dockerfile, README.md, DEPLOY.md
3. For the public folder: Add file -> Create new file -> type  public/index.html  as the name, paste the file contents, Commit.
   Repeat for public/sw.js, public/manifest.json, public/icon.svg
4. You can delete the old private lowband-call repo afterwards.

## 3. Koyeb
Create Service -> GitHub -> in the "Public GitHub repository" box paste
https://github.com/YOUR_USERNAME/lowband-call-app  and press Import.
- Builder: Dockerfile
- Instance: Free
- Region: Singapore (if available)
- Environment variables (add these two):
    MONGO_URI   = your new connection string   (choose "Secret" if offered)
    JWT_SECRET  = any long random text, for example 40 random letters and numbers
- Exposed port: 8000 (HTTP)
- Health check: HTTP, port 8000, path /health
- Deploy. Open the https://....koyeb.app URL when it shows Healthy.

Note: auto-deploy is not available for public-repo imports. After you change files on GitHub, press Redeploy in Koyeb.

## 4. Keep it awake
The free instance sleeps after about 1 hour without traffic. Add a free monitor at uptimerobot.com:
HTTP(s) monitor, URL https://YOUR-APP.koyeb.app/health, every 5 minutes.

## 5. Optional env variables
TURN_URL, TURN_USER, TURN_PASS (TURN server), RING_TIMEOUT_SEC (0 = ring forever), DB_NAME

## Updating an existing Koyeb deployment to this version
1. On GitHub, replace these files with the ones from this zip (open file -> pencil icon -> paste, or Add file -> Upload files):
   server.js, package.json, public/index.html, public/sw.js, public/manifest.json, public/icon.svg
   (config.js only if you have not already switched it to the environment-variable version)
2. In Koyeb press Redeploy. The first start creates the push-notification keys automatically in your MongoDB.
3. On both phones: open the site, sign in, and in Settings -> Permissions turn on Microphone and Call alerts.
   Then Chrome menu -> Add to Home screen, and set Chrome battery to Unrestricted.

## What is new in this version
- Weak-network mode: if the direct connection does not come up in about 6 seconds, audio is relayed through the server automatically (Chrome 94+).
- Call alerts (Web Push): ring notification with Answer / Decline even when Chrome is closed.
- Permissions switches, audio switches, adaptive quality, new design.
