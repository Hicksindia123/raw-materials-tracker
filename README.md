# Raw Materials Tracker

**Live app:** https://hicksindia123.github.io/raw-materials-tracker/

Tracks raw-material stock across the Replacement and Production departments, works out what is short against a production target, and runs the purchase pipeline from order to hand-over.

## Stack

| Part | Role |
|---|---|
| React + Vite (GitHub Pages) | User interface only. It holds no secrets. |
| Google Identity Services | Sign-in. Gives the browser a signed ID token. |
| Google Apps Script Web App | The API. Verifies the token, checks the user's role, then reads or writes the Sheet. |
| Google Sheets | The database: one spreadsheet with 8 tabs. |

The browser asks and the Apps Script decides. Every permission check happens in the backend.

## Layout

```
frontend/  React + Vite app (cd frontend; npm install; npm run dev)
backend/   Apps Script source (paste into the Sheet's Apps Script editor)
docs/      Setup guides, one per phase
tools/     Development helpers (api-tester.html: call the backend from a browser)
tests/     node tests/backend-harness.js: runs the backend against a mock Sheet (135 checks)
```

## Deploying the backend

The Apps Script project is linked with [clasp](https://github.com/google/clasp) (`backend/.clasp.json`).
From the project root, logged in to clasp as the Sheet owner:

```
node scripts/deploy-backend.mjs "what changed"
```

This pushes `Code.gs`, `Setup.gs` and `appsscript.json`, creates a new version, moves the existing Web App
deployment (`backend/deployment.json`) to it so the `/exec` URL never changes, and checks the live version.

## Build progress

- [x] Phase 0: Google Cloud, OAuth and the Sheet ([guide](docs/PHASE-0-SETUP.md))
- [x] Phase 1: Apps Script backend ([guide and API reference](docs/PHASE-1-BACKEND.md))
- [x] Phase 2: React scaffold, sign-in, role routing ([guide](docs/PHASE-2-FRONTEND.md))
- [ ] Phase 3: Admin: products, BOM, users ([guide](docs/PHASE-3-ADMIN.md))
- [ ] Phase 4: Replacement module ([guide](docs/PHASE-4-REPLACEMENT.md))
- [ ] Phase 5: Production module ([guide](docs/PHASE-5-PRODUCTION.md))
- [ ] Phase 6: Shortage dashboard and order generation ([guide](docs/PHASE-6-SHORTAGE.md))
- [ ] Phase 7: Purchase pipeline ([guide](docs/PHASE-7-PURCHASE.md))
- [ ] Phase 8: Receiving and hand-over ([guide](docs/PHASE-8-RECEIVING.md))
- [ ] Phase 9: Deploy to GitHub Pages and harden ([guide](docs/PHASE-9-DEPLOY.md))

## Security rule

Never commit or ship a client secret, a service-account key or an API key. The only Google value the frontend uses is the OAuth **Client ID**, which is public by design.
