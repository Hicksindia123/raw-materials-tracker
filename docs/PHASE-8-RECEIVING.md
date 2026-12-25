# Phase 8: Receiving and hand-over

**Goal:** close the loop. Purchase records what actually arrived (partial deliveries included), and Admin checks it and hands
it over, which adds it to Production's stock.
**Done when:** an order goes from *Expected shipment* through a partial and then a full receipt, is handed over, and the
Production count and shortage dashboard reflect it.

## Backend

One new action, **`getStockReport`** (Admin), returns every variant's stock in one call. Deployed as **v1.1.0** with
`node scripts/deploy-backend.mjs`; the `/exec` URL is unchanged. `receiveGoods` and `handoverToProduction` already existed.

## Purchase: Receive goods (`#/purchase`)

- Cards get a green **Receive goods** button once the order is placed (*Order placed* through *Expected shipment*) and
  until nothing is outstanding.
- It opens the number pad, showing *Ordered 80 · received 0 · 80 to come*. Enter what arrived, or tap **All 80**, then
  **Receive**. You can't enter more than is still to come.
- The card moves to **Goods received** with a progress bar and either:
  - *"30 still to come"*: a partial delivery. **Receive goods** stays on the card for the rest; or
  - *"Fully received: waiting for Admin to hand over to production."*
- Each receipt adds a row to **OrderReceipts**. Several partial deliveries are normal.

## Admin: Stock & hand-over (`#/admin/stock`)

A new Admin tab, between *Shortage* and *Products & BOM*.

**Waiting for hand-over** lists, per variant, everything Purchase has received that isn't in Production's stock yet. After
checking the goods, press **Hand over to production → Yes, hand over**:

- Production's on-hand count for each material goes up by the received quantity. A new **ProductionCount** row is added,
  as `latest + received`.
- Those receipts are stamped `handed_over_at`, so they can never be handed over twice.
- Orders that are fully received **and** fully handed over move to **Handed to production** (closed).
  A partly received order stays open for the rest.

**Stock by material** shows, per variant, what's on hand across both departments:

| Column | Meaning |
|---|---|
| Replacement | Replacement net stock |
| Production | Production's latest on-hand count (includes handed-over goods) |
| Available | Replacement + Production |
| On order | ordered but not yet received |
| Awaiting hand-over | received but not yet handed over |

Filter by variant, or **Refresh** after changes elsewhere.

## The full loop

1. **Admin → Shortage:** set a target, **Send to purchase**.
2. **Purchase:** place the order, add PI and dates, and **Receive goods** as deliveries arrive.
3. **Admin → Stock & hand-over:** **Hand over to production**.
4. Production's count goes up. On **Shortage**, the material is no longer *on order* but *available*, so it isn't ordered again.

## Try it

1. Take an order on the Purchase board to *Expected shipment* (or any placed status), **Receive goods** for *part* of it.
   The card shows *still to come*, and **OrderReceipts** gets a row.
2. **Admin → Stock & hand-over:** the material appears under *Waiting for hand-over*. Hand it over: you get a green toast,
   **ProductionCount** gets a row, and Production's screen shows the higher count.
3. Receive the rest, hand over again. The order moves to **Handed to production**.

## Phase 8 checklist

- [ ] Partial and full receipts work; you can't receive more than is outstanding
- [ ] Received goods appear under *Waiting for hand-over*
- [ ] Hand-over raises Production stock, and fully received orders close
- [ ] Stock by material shows Replacement, Production, on order and awaiting hand-over per material
