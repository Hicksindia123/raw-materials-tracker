# Phase 5: Production module

**Goal:** at the end of the day, Production declares how much of each material is actually on hand, in one screen and one tap.
**Done when:** a Production user submits a count for a variant and sees the green "Submitted today" confirmation.

No backend change: this uses `getProductionStock` and `submitProductionCount` from Phase 1.

## The screen (`#/production`)

1. **Pick the variant.** This is the same picker as Replacement, and the app remembers the last one used here.
2. **A status line** at the top:
   - green **✓ Submitted today at 18:30**: today's count is in, and can be submitted again if something changed;
   - amber **Not submitted today yet**, with the last submission time;
   - blue **First count for this variant**: what you submit becomes the opening stock.
3. **One row per material**, pre-filled with the last count and labelled *Last: 180 · 24 Dec, 18:05*. Tapping a field selects
   its number so you can type straight over it. Changing a value shows the difference (*−5 since last count*).
   The phone keyboard's **Next** moves down the list, and **Done** on the last field submits.
4. **Submit today's count** sends every row together. Each row must have a count (0 is fine). If any are missing, the
   first one is highlighted and nothing is sent.
5. After saving, the form refills from what the backend stored and the status turns green.
   If saving fails, your typed numbers stay put and a red toast says why.

If you try to switch variant or leave the page with counts you haven't submitted, the app asks first.

**How it's stored:** each submission adds one row per material to **ProductionCount**. The newest row is the current
on-hand figure. Old rows are never changed, so every day's count stays in the history. A material's first-ever row is marked
`is_opening = TRUE`.

## Try it

1. Sign in as Production (or Admin) and open **Production**.
2. Change one number. The *since last count* difference appears.
3. Tap **Submit today's count**. You get a green toast and *Submitted today at …*, and the **ProductionCount** tab gains one
   row per material.
4. Clear a field and submit. The app asks for the missing count instead of sending it.

## Phase 5 checklist

- [ ] Fields are pre-filled with the last count, and the first count for a variant is labelled as opening stock
- [ ] Submitting adds rows to ProductionCount and shows *Submitted today*
- [ ] Blank or negative counts are refused before sending
- [ ] Switching variant with unsaved counts asks for confirmation
