# Phase 1: Apps Script backend (the API)

**Goal:** a deployed Web App `/exec` URL that reads and writes the Sheet and enforces roles on every call.
**Before you start:** finish [Phase 0](PHASE-0-SETUP.md). You need the OAuth **Client ID** and the Sheet with its 8 tabs.
**Done when:** `whoami` returns your role from the live `/exec` URL, and a fake token is refused.

Files, all in [`backend/`](../backend):

| File | What it is |
|---|---|
| `Code.gs` | The API: token check, role check, and every action |
| `Setup.gs` | Builds the tabs, and holds the schema that `Code.gs` reads. Updated in this phase, so paste it again. |
| `appsscript.json` | Project settings: time zone `Asia/Kolkata`, V8 runtime, web-app defaults |

---

## Step 1: Put the code in the Apps Script project

1. Open the Sheet, then **Extensions → Apps Script** (project `RMT Backend`).
2. **Setup.gs**: replace the whole file with the new [`backend/Setup.gs`](../backend/Setup.gs). It adds three columns.
3. **Code.gs**: replace its contents with [`backend/Code.gs`](../backend/Code.gs).
4. **appsscript.json**: click ⚙ **Project Settings** and tick **Show "appsscript.json" manifest file in editor**.
   Go back to the **Editor**, open `appsscript.json`, and replace it with [`backend/appsscript.json`](../backend/appsscript.json).
   If your team isn't in India, change `timeZone` (for example `Asia/Dubai`). It decides what counts as "today".
5. Press **Ctrl+S**.
6. Run **`setupSheets`** again. If you'd already run it in Phase 0, it reports
   *upgraded ReplacementLedger / Orders / OrderReceipts (+1 column)*. Your data is untouched.

## Step 2: Set the Client ID

1. Click ⚙ **Project Settings**, scroll to **Script properties**, and click **Add script property**.
2. Property: `CLIENT_ID`. Value: your Client ID (`…apps.googleusercontent.com`). Click **Save script properties**.

The backend refuses every request with a `CONFIG` error until this is set. Keeping the value in a script property instead of
the code means the same `Code.gs` works for a test copy and the live Sheet.

## Step 3: Run the self-test

1. *(Optional)* If you haven't yet, run **`seedSampleData`** so the shortage check has data.
2. Select **`selfTest`** and click **Run**. Approve the new permissions: the backend now also calls Google's token checker.
3. You should see every line ticked:

```
✔ CLIENT_ID script property is set
✔ a fake sign-in token is refused
✔ a request without a token is refused
✔ you@company.com is an active user: Admin
✔ 401R shortage matches the Build Plan: 50 / 0 / 120 / 0 / 150
```

## Step 4: Deploy as a Web App

1. Click **Deploy → New deployment**.
2. Next to *Select type*, click the ⚙ gear and choose **Web app**.
3. Description: `v1`.
4. **Execute as: Me**. The script reads and writes the Sheet with your access.
5. **Who has access: Anyone**. This is required so the browser can reach it. It is safe because every call must carry a
   valid Google sign-in token, and the role check happens inside the script.
6. Click **Deploy**, then **Authorize access** if asked.
7. Copy the **Web app URL**. It ends in `/exec`. This is your API address.

Quick check: open the `/exec` URL in a browser tab. You should see
`{"ok":true,"data":{"service":"raw-materials-tracker",...}}`.

### Updating the code later (important)

Saving `Code.gs` does **not** change the live API. To publish a change:
**Deploy → Manage deployments → ✏ Edit** (on the existing deployment) **→ Version: New version → Deploy.**

Edit the existing deployment as above and the `/exec` URL **stays the same**. "New deployment" would give you a different
URL, which the React app would then need to be told about.

## Step 5: Test from a browser (the real end-to-end check)

`tools/api-tester.html` is a small page that signs you in with Google and calls any action. It must be served from
`http://localhost:5173`, because that's the origin you allowed in the OAuth client.

```powershell
# from the project folder; either one works
npx --yes serve -l 5173 tools
# or
python -m http.server 5173 --directory tools
```

Open <http://localhost:5173/api-tester.html>, paste the Client ID and the `/exec` URL, click **Save and show the sign-in button**,
sign in, then:

1. **whoami** → **Send as me**. You should get `"role": "Admin"`. **This is the Phase 1 finish line.**
2. **Send with a fake token** → `UNAUTHENTICATED`. This is the deny path.
3. Sign in with a Google account that is **not** in Users: `whoami` returns `"role": null`, and every other action returns `FORBIDDEN`.
4. Try `computeShortage` with `{"variant":"401R"}` to see the shortage table as JSON.

A note for later: the sample data's IDs (`M-401R-BODY` and so on) are filled into the tester's example payloads. Delete
the sample rows from the Sheet before go-live.

---

## API reference

Every request is `POST <exec URL>` with header `Content-Type: text/plain` and body
`{"action": "...", "token": "<Google ID token>", "payload": {...}}`. Every response is HTTP 200 with JSON:
`{"ok": true, "data": ...}` or `{"ok": false, "error": {"code": "...", "message": "..."}}`.

**Admin can call every action.** The *Roles* column below lists who else can.

| Action | Roles | Payload | Returns |
|---|---|---|---|
| `whoami` | any signed-in user | — | `{email, name, roles[], role}`. `role` is `null` if the user isn't listed |
| `listProducts` | all roles | Admin may add `includeInactive: true` | products |
| `listMaterials` | all roles | `variant` (Admin may omit it to get all) | materials with `unit_per_product` |
| `getReplacementStock` | Replacement | `variant` | per material `recovered, issued, net`, plus `todayEntries` with `can_undo` |
| `addReplacementEntry` | Replacement | `variant, material_id, direction (IN/OUT), qty, note?` | the entry and the new stock. OUT can't exceed stock |
| `reverseReplacementEntry` | Replacement | `entry_id` | an opposite entry that undoes it. Replacement users: own entries from today only |
| `getProductionStock` | Production | `variant` | per material the latest `on_hand_qty`, plus `last_submitted_at` |
| `submitProductionCount` | Production | `variant, counts: [{material_id, on_hand_qty}]` | the updated stock. A material's first count is marked as opening |
| `listTargets` | Admin | — | the active target per variant |
| `setTarget` | Admin | `variant, units` | the new target (the old one is kept but marked inactive) |
| `computeShortage` | Admin | `variant` | per material `required, replacement, production, available, on_order, order_qty` |
| `generateOrders` | Admin | `variant` | the New orders it created. Pressing it again creates none |
| `handoverToProduction` | Admin | `variant` | quantities moved into production stock, and the orders that closed |
| `getStockReport` | Admin | — | every active variant's materials with `replacement, production, available, on_order` (not yet received) and `awaiting_handover` (received, not handed over). Added in v1.1.0 |
| `listOrders` | Purchase | `status?, variant?` | `{statuses, manual_statuses, orders}`, with received / outstanding qty on each order |
| `updateOrderStatus` | Purchase | `order_id, fields: {status?, supplier?, pi_no?, pi_url?, dispatch_date?, expected_shipment?, note?}` | the updated order |
| `receiveGoods` | Purchase | `order_id, qty, material_id?` | the order. Partial receipts are fine; a receipt can't exceed what's outstanding |
| `listUsers` / `upsertUser` | Admin | `email, role, name?, active?` | all users. One row per (email, role) |
| `upsertProduct` | Admin | `product_id?` (omit to create), `category, variant, active?` | the product |
| `upsertMaterial` | Admin | `material_id?` (omit to create), `variant, material_name, unit_per_product, active?` | the material |

Error codes:

| Code | Meaning |
|---|---|
| `UNAUTHENTICATED` | The token is missing, fake, expired, or for another app. The frontend should sign the user in again. |
| `FORBIDDEN` | Not listed in Users, or the role isn't allowed. |
| `BAD_REQUEST` | Invalid input. The message says which field. |
| `NOT_FOUND` | Unknown variant, material or order. |
| `CONFLICT` | A business rule stopped it, e.g. stock would go negative or the order is closed. |
| `BUSY` | Another write held the lock for 20 s. Retry. |
| `CONFIG` | A setup problem, e.g. a missing script property or changed headers. |
| `INTERNAL` | A bug. The details are in **Apps Script → Executions**. |

## Where this goes beyond the Build Plan

These choices were needed to make the plan's design work correctly:

1. **Shortage subtracts what's already on order.** `order_qty = max(0, required − available − on_order)`. Without this,
   pressing *Send to purchase* twice would order everything twice. On the plan's worked example the answer is unchanged
   (50 / 0 / 120 / 0 / 150), because nothing is on order yet.
2. **Three new columns:** `ReplacementLedger.reverses` (undo is a new, opposite entry, and the ledger is never edited),
   `Orders.updated_at` (the plan's "timestamp on each move"), and `OrderReceipts.handed_over_at` (so a received quantity
   is handed to production exactly once, including partial receipts).
3. **"Goods received" and "Handed to production" are set by the system,** through Receive and Hand-over, not by dragging.
   That keeps stock correct. Once goods are received, an order can't be moved back to an earlier status.
4. **Extra actions** for later phases: `reverseReplacementEntry` (Phase 4 undo), `listTargets` (Phase 6), and
   `listUsers` / `upsertUser` / `upsertProduct` / `upsertMaterial` (Phase 3 "save" actions).
5. **Admin can do everything**, matching the plan's "Can see: Everything".

## Phase 1 checklist

- [ ] `Setup.gs`, `Code.gs` and `appsscript.json` pasted, and `setupSheets` re-run
- [ ] `CLIENT_ID` script property set
- [ ] `selfTest` all ✔
- [ ] Deployed as Web app (Execute as **Me**, access **Anyone**), `/exec` URL copied
- [ ] `/exec` opened in a browser shows `"ok": true`
- [ ] `whoami` from `api-tester.html` returns your role
- [ ] A fake token returns `UNAUTHENTICATED`, and an unlisted account returns `role: null` / `FORBIDDEN`
