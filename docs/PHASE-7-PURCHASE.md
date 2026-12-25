# Phase 7: Purchase pipeline

**Goal:** Purchase (Nitin) works the orders that Admin sent from the shortage dashboard, moving each one through its statuses
and recording supplier, PI and shipping dates.
**Done when:** an order can be taken from *New* to *Expected shipment*, including a detour through *Unable to get parts*.

No backend change: this uses `listOrders` and `updateOrderStatus` from Phase 1.

## The board (`#/purchase`)

One column per status, left to right:

`New → Order placed → (Unable to get parts) → PI received → Dispatched → Expected shipment → Goods received → Handed to production`

On a phone the columns scroll sideways one at a time. On a computer they sit side by side. Each column shows how many
orders it holds; the last column shows the 10 most recent.

### Each card

- Material, variant, quantity ordered, and when it was ordered.
- Whatever has been filled in so far: supplier, **PI number** (a link when a PI file was attached), dispatch date,
  expected shipment, note.
- **A one-tap next step** opens the details with the next status already chosen and the right field ready to type in:

  | From | Button | Field to fill in |
  |---|---|---|
  | New | Mark order placed | Supplier |
  | Order placed | PI received | PI number (and PI file link) |
  | PI received | Mark dispatched | Dispatch date |
  | Dispatched | Set expected shipment | Expected shipment |
  | Unable to get parts | Retry: order placed | Supplier (try another one) |

- **Details** opens the same form without changing the status.
- **Move to…** (or drag the card onto another column on a computer) changes the status directly.
- Stalled cards (*Unable to get parts*) have an amber border and say so in words.

### Rules

- **Goods received** and **Handed to production** can't be chosen by hand. Receiving goods (Phase 8) and Admin's hand-over
  set them, so stock stays correct. Received orders can't be dragged or moved back.
- **PI file link** must be an `https://` link. Upload the PDF to the shared Google Drive folder and paste its link.
  Files never go through the app itself.
- Every change records who made it and when (*Last changed by … · today at 12:00* in the details).
- Changes show up immediately. If the backend refuses one, the card goes back where it was and a red toast says why.
- **Refresh** reloads the board, for example to see orders Admin has just sent.

## Try it

1. Send a shortage to Purchase from **Admin → Shortage** (Phase 6).
2. Open **Purchase**. The orders are cards under **New**.
3. Tap **Mark order placed**, type a supplier, and **Save**. The card moves to *Order placed*, and the **Orders** tab shows
   the new status, supplier, `updated_by` and `updated_at`.
4. Use **Move to… → Unable to get parts**, then **Retry: order placed** with a different supplier.
5. Continue with **PI received** (add a PI number and a Drive link), **Mark dispatched**, and **Set expected shipment**.

## Phase 7 checklist

- [ ] Orders from *Send to purchase* appear under **New**
- [ ] Next-step buttons, *Move to…* and drag all move cards and update the Orders tab
- [ ] Supplier, PI number/link and dates save and show on the card
- [ ] *Unable to get parts* can be retried
- [ ] Goods received / Handed to production can't be set by hand
