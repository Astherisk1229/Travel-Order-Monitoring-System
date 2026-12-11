# Deploying TOMS to Render

The app is a client-only Vite + React single-page app that talks to Firebase
(Auth + Firestore) straight from the browser. That makes it a **Render Static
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

### 3. Allow the Render domain in Firebase (required for Google sign-in)
Without this, the Google sign-in popup fails with `auth/unauthorized-domain`.

1. Open https://console.firebase.google.com and pick project
   `gen-lang-client-0220194887`.
2. **Authentication → Settings → Authorized domains → Add domain**.
3. Add `travel-order-monitoring-system.onrender.com` (your actual Render
   hostname, no `https://`).

### 4. Publish the Firestore rules (required after every change to `firestore.rules`)
The app reserves each TO # in a `toNumberLocks` collection and keeps yearly
counters in `toCounters`. The rules for both live in `firestore.rules`; until
they are published, **every save fails with a permission error**.

1. Firebase console → **Firestore Database → Rules**.
2. Replace the rules with the contents of `firestore.rules` and click **Publish**.
3. Publish the rules **before** the new app version goes live.

(With the Firebase CLI: `firebase deploy --only firestore:rules`.)

After the first sign-in with the new version, each user's browser reserves the
TO numbers of their existing orders once. Signing in once as the admin does
this for every order.

### 5. Test
Open the Render URL, sign in with Google, and create or load a travel order.

## Notes

- **Firebase keys in `firebase-applet-config.json`:** Firebase web config is
  public by design (it ships to every browser anyway); access is controlled by
  `firestore.rules` and Authorized domains, so it's fine to commit. Make sure
  the deployed rules match `firestore.rules`.
- **No env vars needed.** The app doesn't use the Gemini API at runtime, so do
  not add `GEMINI_API_KEY` to Render.
- Every push to `main` redeploys automatically.
