# Phase 9: Deploy to GitHub Pages and go live

**Goal:** the app is published at `https://<github-user>.github.io/<repo>/`, every push to `main` redeploys it, and the
security checks pass from the live URL.

## What's already set up in the repo

| Piece | Where | Why |
|---|---|---|
| Relative asset paths | `frontend/vite.config.js` → `base: './'` | Works under any repo name, so there's no `base: '/<repo>/'` to keep in sync |
| HashRouter | `frontend/src/App.jsx` | Links like `#/admin` work on Pages, which can't rewrite URLs. No `404.html` trick needed |
| Build config | `frontend/.env.production` (committed) | Client ID + `/exec` URL, both public by design, so there are no repo secrets to set up |
| Deploy workflow | `.github/workflows/deploy-pages.yml` | On push to `main`: install, lint, test, build, check the config is in the build, publish |
| Content-Security-Policy | added to `index.html` at build time | Scripts and connections only to this site, Google Sign-In and the Apps Script |

The backend isn't part of this. It's deployed with `node scripts/deploy-backend.mjs` and keeps its URL.

## Step 1: Create the GitHub repository and push

1. On github.com, create a repository, e.g. `raw-materials-tracker`.
   - **Public** is required for GitHub Pages on a free plan. Nothing secret is in the repo: the Client ID and `/exec` URL
     are public by design, the Build Plan PDF is git-ignored, and access is controlled by the Users tab.
   - Don't add a README, .gitignore or licence (the repo already has them).
2. Connect and push (from the project folder):
   ```powershell
   git remote add origin https://github.com/<github-user>/<repo>.git
   git push -u origin main
   ```

## Step 2: Turn on GitHub Pages

Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.

Then **Actions → Deploy to GitHub Pages → Run workflow** (or push any change under `frontend/`). When it goes green,
the job summary shows the URL: `https://<github-user>.github.io/<repo>/`.

## Step 3: Allow the live site to sign in

Google Cloud console → **Google Auth Platform → Clients → RMT web → Authorized JavaScript origins → + Add URI**:

```
https://<github-user>.github.io
```

The origin only: **no repo path and no trailing slash**. Keep `http://localhost:5173` for development. Changes can take a
few minutes to apply.

## Step 4: Go-live checklist

Test from the **live URL**, on a computer and on a phone.

- [ ] **Sign-in works:** sign in as Admin and land on *Shortage*.
- [ ] **Deep link works:** open `https://<github-user>.github.io/<repo>/#/admin/users` directly in a new tab.
- [ ] **Deny path:** sign in with a Google account that is **not** in the Users tab. You see *No access yet*, and no data.
- [ ] **Role boundaries:** a Production user who opens `#/admin` is sent back to *Production*.
- [ ] **Backend access setting** is still *Execute as: Me* / *Anyone*. Opening the `/exec` URL in a browser shows
      `"ok": true` and `"version": "1.1.0"`.
- [ ] **Each role does one real action:** a Replacement entry, a Production count, a target and *Send to purchase*, an order
      moved and received, a hand-over.
- [ ] **Sample data removed:** delete the 401R sample rows from the Sheet if you loaded them (Products, Materials, Targets,
      ReplacementLedger, ProductionCount, and any test Orders/OrderReceipts), and add your real products in *Products & BOM*.
- [ ] **Unused backend deployments archived:** the old `AKfycbwaDl63…` deployment and the "HEAD" test one, so only the URL
      the app uses stays live.
- [ ] **Team added:** every user in *Admin → Users* with the right role. If the consent screen is *External / Testing*,
      also added as test users in Google Cloud.
- [ ] **Backup:** in the Sheet, *File → Make a copy* now, and before any schema change. *File → Version history* can
      restore earlier states.

## Updating the app later

- **Frontend:** commit and push to `main`. The workflow lints, tests and redeploys automatically (about 1–2 minutes).
  A failing test stops the deploy, so the live site stays on the last good version.
- **Backend:** `node scripts/deploy-backend.mjs "what changed"` (same `/exec` URL, so there's no frontend change).

## If something goes wrong

| Symptom | Fix |
|---|---|
| Blank page on the live URL | Check **Actions** for a failed run. A hard refresh (**Ctrl+Shift+R**) clears an old cached build. |
| Google button missing, or an "origin" error | Step 3: the `https://<github-user>.github.io` origin is missing or has a path or trailing slash. |
| "App not configured yet" | `frontend/.env.production` is missing or wrong. The workflow's config check should catch this first. |
| Sign-in works locally but not live | Make sure the live origin is in the OAuth client, then wait a few minutes. |
