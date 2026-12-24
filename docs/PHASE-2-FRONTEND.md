# Phase 2: React app, sign-in and role routing

**Goal:** people sign in with Google and land on their own role's home page.
**Before you start:** Phase 1 is deployed. You need the OAuth **Client ID** and the Apps Script **`/exec` URL**.
**Done when:** you sign in at `http://localhost:5173` and land on the Admin page, and an unlisted account sees "No access yet".

The app lives in [`frontend/`](../frontend) (React 19, Vite, Tailwind CSS 4, React Router with `HashRouter`).

---

## Step 1: Configure

```powershell
cd frontend
copy .env.example .env.local
```

Open `frontend/.env.local` and fill in both values:

```
VITE_GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
VITE_APPS_SCRIPT_URL=https://script.google.com/macros/s/AKfy.../exec
```

Neither value is secret, but `.env.local` is git-ignored so each machine (and, in Phase 9, GitHub) has its own copy.
If either value is missing or malformed, the app shows an **"App not configured yet"** screen listing exactly what's wrong.

## Step 2: Run

```powershell
npm install      # first time only
npm run dev
```

Open **<http://localhost:5173>**. Use exactly this address, not `127.0.0.1` and not another port: Google only allows
sign-in from the origins listed on your OAuth client. The dev server refuses to start on any other port for this reason.

## Step 3: Check it works

| Try | Expected |
|---|---|
| Open the app | The sign-in card with a Google button |
| Sign in with your (Admin) account | You land on **#/admin**. The top bar shows your name, roles, picture and links to all four areas |
| Refresh the page | Still signed in: the session survives a refresh until the tab closes |
| Visit `#/purchase` while signed in as Admin | It opens, because Admin can see every area |
| Sign in as a Production-only user, then visit `#/admin` | You're sent back to **#/production** |
| Sign in with an account that isn't in the Users tab | **"No access yet"**, showing that email, with a sign-out button |
| Click **Sign out** | Back to the sign-in card. Google won't auto-sign you in again until you click |

To test another role without a second Google account, temporarily change your own row in the Users tab (or add a second
row for your email with another role). Remember that only the backend's check is real security. These redirects are tidiness.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| You pick your account in Google's window, it closes, and you're back on the sign-in card. The console shows *"Cross-Origin-Opener-Policy policy would block the window.postMessage call"* | The pop-up couldn't hand the token back to the page. Fixed: the button uses FedCM (Chrome's own sign-in dialog) and the dev server sends `Cross-Origin-Opener-Policy: same-origin-allow-popups`. Restart `npm run dev` after pulling, then hard-refresh with **Ctrl+Shift+R**. |
| Red box **"Sign-in failed (CONFIG)"** | The backend's `CLIENT_ID` script property is missing or different from `.env.local`. |
| Amber note *"issued for a different app"* | Same as above: the two Client IDs don't match exactly. |
| *"No access yet"* | The email isn't in the Users tab, or `active` isn't TRUE. |
| The Google button never appears | `http://localhost:5173` is missing from the OAuth client's Authorized JavaScript origins (changes can take a few minutes). |

The browser console (F12) logs `[auth] Google credential received` when Google hands over a token, and
`[auth] whoami failed: <code>` if the backend refuses it. Those two lines show which side a problem is on.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on http://localhost:5173 |
| `npm test` | Runs the 28 unit tests (API helper, auth flows, role routing) |
| `npm run lint` | Lints with oxlint |
| `npm run build` | Production build into `frontend/dist` (deployed in Phase 9) |

---

## How it fits together

```
src/
  config.js              reads and validates the two .env values
  lib/api.js             api(action, payload, token) → POST text/plain → data or ApiError
  auth/
    google.js            loads Google Identity Services once; renders the button; silent refresh
    session.js           keeps the ID token in sessionStorage (cleared when the tab closes)
    AuthProvider.jsx     sign-in state; whoami; call(); sign-out; expiry handling
    guards.jsx           RequireAuth, RequireRole, RoleRedirect
    roles.js             role → home route; who can open which area
  components/            AppShell + TopBar, toasts, shared button styles
  pages/                 sign-in, no-access, config screen, the four role homes (placeholders)
  AppRoutes.jsx          the route table
```

**Sign-in flow.** When Google issues an ID token, the app calls `whoami` with it. The backend verifies the token and returns the
roles from the Users tab. The app then routes to `#/admin`, `#/replacement`, `#/production` or `#/purchase`, or to
`#/no-access` when the role is `null`.

**Calling the backend from later phases.** Use the `call` function from `useAuth()`. It attaches the token for you:

```jsx
const { call } = useAuth()
const toast = useToast()

const stock = await call('getReplacementStock', { variant: '401R' })
try {
  await call('addReplacementEntry', { variant, material_id, direction: 'IN', qty })
  toast.success('Saved')
} catch (err) {
  toast.error(err.message)
}
```

If any call comes back `UNAUTHENTICATED` (for example the token expired), the app signs the user out and the sign-in page says
*"Your session expired. Please sign in again."*

**Token expiry.** Google ID tokens last about an hour. Five minutes before expiry the app asks Google for a fresh one. With
auto-select this usually happens without a click; otherwise a small Google prompt appears.

**Users with two roles** get links to both areas in the top bar. Admin gets links to all four. A single-role user sees no
area links at all ("no role switcher, no clutter").

## Phase 2 checklist

- [ ] `frontend/.env.local` created with both values
- [ ] `npm run dev` serves http://localhost:5173 and shows the sign-in card
- [ ] Signing in as Admin lands on **Admin**, with your name in the top bar
- [ ] Refreshing keeps you signed in, and **Sign out** returns to the sign-in card
- [ ] An account that isn't in Users sees **"No access yet"**
- [ ] A Production-only user who opens `#/admin` is redirected to **Production**
