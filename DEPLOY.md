# Deploy on Koyeb (step by step)

## 1. Put the project on GitHub (PRIVATE repo)
config.js contains your database password, so the repo must be private.

    cd lowband-call
    git init
    git add .
    git commit -m "Lowband Call"
    git branch -M main
    git remote add origin https://github.com/YOUR_USERNAME/lowband-call.git
    git push -u origin main

Create the empty repo first on github.com with "Private" selected.

## 2. MongoDB Atlas
Atlas -> Network Access -> Add IP Address -> Allow access from anywhere (0.0.0.0/0).
(Koyeb has no fixed IP, so this is required.)

## 3. Create the Koyeb service
1. Sign in at koyeb.com (GitHub login is easiest), connect GitHub and allow access to the repo.
2. Create Service -> GitHub -> choose lowband-call, branch main.
3. Builder: Dockerfile (it is detected automatically).
4. Instance: Free.
5. Region: Singapore (closest to India), if offered.
6. Exposed port: 8000, protocol HTTP, path /
7. Health check: HTTP, port 8000, path /health
8. Click Deploy. Wait until the status is Healthy.
9. Open the public URL Koyeb shows (https://...koyeb.app) on both phones.

## 4. First test
Open the URL on 2 devices, register 2 different numbers, dial one from the other.
On Android: Chrome menu -> Add to Home screen (installs it as an app).

## 5. Updating later
Edit files -> git add . -> git commit -m "update" -> git push. Koyeb redeploys automatically.

## 6. Keep it awake (important)
The free instance goes to sleep after about 1 hour without traffic, and a sleeping server cannot ring incoming calls.
Create a free monitor at uptimerobot.com: HTTP(s), URL https://YOUR-APP.koyeb.app/health, interval 5 minutes.

## 7. Weak internet
Add a TURN server in config.js (ICE_SERVERS) for reliable calls on mobile networks.
