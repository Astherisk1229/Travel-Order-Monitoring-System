# Deploying TOMS to Render

The app is a client-only Vite + React single-page app that talks to Firebase
(Firestore) straight from the browser. There is no sign-in: anyone who opens
the site URL can view, add, edit and delete travel orders. That makes it a **Render Static
Site**: free, no server, no sleeping.

## What's already set up

- `render.yaml` builds with `bun install --frozen-lockfile && bun run build`,
  publishes `./dist`, and rewrites every path to `index.html`.
- `.gitignore` keeps `node_modules/`, `dist/`, `.env*` and all logs
  (including `firebase-debug.log`) out of the repo.

## Steps

### 1. Put the project on GitHub
Render deploys from a Git repo. From the project folder:

```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/<you>/travel-order-monitoring-system.git
git push -u origin main
```

(Create the empty repo on github.com first. Private is fine.)
Check that `firebase-debug.log` is **not** listed by `git status` before committing.

### 2. Create the site on Render
1. Go to https://dashboard.render.com and choose **New → Blueprint**.
2. Connect GitHub and pick the repo. Render reads `render.yaml`.
3. Click **Apply**. The first build takes a minute or two.
4. You'll get a URL like `https://travel-order-monitoring-system.onrender.com`.

(Alternative without the Blueprint: **New → Static Site**, build command
`bun install --frozen-lockfile && bun run build`, publish directory `dist`, add
env var `BUN_VERSION=1.4.4`, and add a rewrite `/*` → `/index.html` under
Redirects/Rewrites.)

### 3. (No sign-in setup needed)
The app no longer uses Google sign-in, so no Authorized domains entry is needed.

### 4. Publish the Firestore rules (required after every change to `firestore.rules`)
The app reserves each TO # in a `toNumberLocks` collection and keeps yearly
counters in `toCounters`. The rules for both live in `firestore.rules`; until
they are published, **every save fails with a permission error**.

1. Firebase console → **Firestore Database → Rules**.
2. Replace the rules with the contents of `firestore.rules` and click **Publish**.
3. Publish the rules **before** the new app version goes live.

(With the Firebase CLI: `firebase deploy --only firestore:rules`.)

The first time the app is opened after an update, the browser reserves the TO
numbers of all existing orders once.

### 5. Test
Open the Render URL and create or load a travel order.

## Notes

- **Firebase keys in `firebase-applet-config.json`:** Firebase web config is
  public by design (it ships to every browser anyway); what can be written is
  controlled by `firestore.rules`. Because there is no sign-in, anyone who has
  this config (it is in the public repo and in every browser) can read and
  change the travel orders. Make sure
  the deployed rules match `firestore.rules`.
- **No env vars needed.** The app doesn't use the Gemini API at runtime, so do
  not add `GEMINI_API_KEY` to Render.
- Every push to `main` redeploys automatically.
