# Deploy: website on Vercel, game server on Railway

```
Players' browser
   │  https://snow-town.vercel.app        (Vercel: the website, apps/client)
   │
   ├─► https://<server>.up.railway.app    (Railway: apps/server, one port)
   │      /api/*      log in, map, settings, admin
   │      /uploads/*  uploaded posters / PDFs
   │      /colyseus/* multiplayer (WebSocket)
   │        └─► Firebase Firestore        (accounts, maps, settings)
   │
   └─► wss://<project>.livekit.cloud      (LiveKit Cloud: voice and video)
```

Vercel only serves files and short functions; it can't keep the multiplayer WebSockets open,
so the game server runs on Railway. Do the steps in this order: Railway first (you need its
address for Vercel), then Vercel, then tell Railway the Vercel address.

## 0. Before you start

- The code is pushed to GitHub (`railway.json`, `deploy/railway.Dockerfile` and
  `apps/client/vercel.json` must be in the repo).
- Firebase already has your data (see `docs/firebase.md`).
- A **new** `JWT_SECRET` for production (don't reuse the local one). Make one with:
  `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

## 1. LiveKit Cloud (voice and video)

1. https://cloud.livekit.io → sign up → create a project.
2. **Settings → API Keys → Create key**. Keep the window open: the secret is shown once.
3. Note three things: the **WebSocket URL** (`wss://<project>.livekit.cloud`), the **API Key**
   and the **API Secret**.

## 2. Railway (game server)

1. https://railway.com → sign in with GitHub → **New Project → Deploy from GitHub repo** →
   pick `ONLINE-EVENT`. Railway reads `railway.json` and builds `deploy/railway.Dockerfile`.
2. Open the service → **Variables** → add (Raw Editor is quickest):

   | Variable | Value |
   |---|---|
   | `DATA_BACKEND` | `firebase` |
   | `FIREBASE_SERVICE_ACCOUNT_JSON` | the **whole content** of `apps/server/firebase-key.json` (open it in Notepad, copy all, paste) |
   | `JWT_SECRET` | the new random string from step 0 |
   | `ADMIN_EMAILS` | `chewsian596@gmail.com` |
   | `ALLOWED_EMAIL_DOMAINS` | `gmail.com` |
   | `SMTP_HOST` | `smtp.gmail.com` |
   | `SMTP_PORT` | `465` |
   | `SMTP_USER` | the Gmail address that sends the codes |
   | `SMTP_PASS` | its Gmail App Password (same as in your local `.env`) |
   | `SMTP_FROM` | e.g. `Snow Town <that-address@gmail.com>` (optional) |
   | `LIVEKIT_API_KEY` | from LiveKit Cloud |
   | `LIVEKIT_API_SECRET` | from LiveKit Cloud |
   | `LIVEKIT_PUBLIC_URL` | `wss://<project>.livekit.cloud` |
   | `CLIENT_ORIGIN` | your Vercel address, e.g. `https://snow-town.vercel.app` (fill in after step 3; several allowed, comma separated) |
   | `UPLOAD_DIR` | `/data/uploads` |

   Railway sets `PORT` itself; don't add it. `NODE_ENV=production` is set by the Dockerfile.
3. **Uploads need a disk that survives redeploys**: right-click the service → **Attach volume**
   → mount path `/data`. (Without it, uploaded posters disappear on every deploy. Cloudflare R2
   works too: set the `S3_*` variables from `.env.example` instead of `UPLOAD_DIR`.)
4. **Settings → Networking → Generate Domain**. You get `https://<name>.up.railway.app`.
5. Wait for the deploy to turn green, then open `https://<name>.up.railway.app/health`: it should
   show `{"ok":true,...}`. In **Deployments → View logs** you should see
   `[map] "Winter Event Town" v72 (firebase)`.

## 3. Vercel (website)

1. https://vercel.com → sign in with GitHub → **Add New → Project** → import `ONLINE-EVENT`.
2. **Root Directory: `apps/client`** (click Edit). Framework is detected as Vite; the install and
   build commands come from `apps/client/vercel.json`, leave them.
3. **Environment Variables**:

   | Variable | Value |
   |---|---|
   | `VITE_SERVER_URL` | `https://<name>.up.railway.app` (no slash at the end) |
   | `ENABLE_EXPERIMENTAL_COREPACK` | `1` (so Vercel uses the project's pnpm version) |

4. **Deploy**. You get `https://<project>.vercel.app`.

`VITE_SERVER_URL` is baked into the website when it builds: after changing it, redeploy
(Deployments → ⋯ → Redeploy).

## 4. Connect them

1. Railway → Variables → set `CLIENT_ORIGIN` to the Vercel address (e.g.
   `https://snow-town.vercel.app`). Railway redeploys by itself.
2. Open the Vercel address → sign up / log in → walk around. Open it in a second (incognito)
   window with another account to see each other move and talk.
3. `https://<project>.vercel.app/admin` → log in with the admin account.

## If something doesn't work

| What you see | Check |
|---|---|
| Login page says it can't reach the server / "Failed to fetch" | `VITE_SERVER_URL` on Vercel (then Redeploy), and that `/health` on Railway works |
| Browser console: "blocked by CORS policy" | `CLIENT_ORIGIN` on Railway is exactly the Vercel address (https, no slash at the end) |
| Logged in but stuck / no other players | Railway logs; the Railway domain must be https (it is by default) |
| "Email sending isn't set up yet" | `SMTP_*` variables on Railway |
| No voice/video | `LIVEKIT_PUBLIC_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` on Railway |
| Railway deploy fails with a Firebase error | `FIREBASE_SERVICE_ACCOUNT_JSON` must be the complete file, starting with `{` |
| Uploaded posters gone after a deploy | Volume at `/data` + `UPLOAD_DIR=/data/uploads` |

## Updating later

Push to GitHub: Railway redeploys the server when `apps/server`, `packages/shared` or the
lockfile change, and Vercel rebuilds the website on every push. A changed
`apps/server/data/map.json` is imported as a new map version on the next server start (same as
locally), replacing the editor draft.
