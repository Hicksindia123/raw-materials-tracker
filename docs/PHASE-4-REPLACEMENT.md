# Phase 4: Replacement module

**Goal:** Replacement staff record material recovered from dismantled products (**IN**) and material issued to production
(**OUT**), from a phone, in a couple of taps.
**Done when:** a Replacement user can add and issue stock for a variant, see the count change, and undo a mistake.

No backend change: this uses `getReplacementStock`, `addReplacementEntry` and `reverseReplacementEntry` from Phase 1.

## The screen (`#/replacement`)

1. **Pick the variant.** The category dropdown appears only when there's more than one category; variants are big buttons.
   The app remembers each person's last variant, and the page address includes it (`#/replacement?variant=401R`).
2. **One card per material head**, showing the current **net stock** in large type
   (net = everything recovered − everything issued), plus the recovered and issued totals.
   Materials that need more than one per finished unit show it (for example *2 per unit*).
3. **+ Recovered** or **− Issue** opens a number pad:
   - Tap the digits (or type them on a keyboard), add an optional note, and confirm.
   - *Issue* shows the most you can issue and won't accept more than is in stock. The backend enforces this too.
   - **Esc**, the **×**, or tapping outside closes the pad without saving.
4. The count updates **instantly** (it nudges green when going up, amber when going down) and a toast confirms the save.
   If the save fails, the count goes back and the toast says why.
5. **Today's entries** (tap to expand) lists every movement for this variant today: time, amount, material, and who made it.
   - **Undo** appears on your own entries from today. It adds an opposite entry; nothing is ever edited or deleted.
     The original shows as *undone*, and the undo appears as its own line.
   - Older corrections, or someone else's entries, are for an Admin (Admin can undo any entry).

The very first **+ Recovered** for a material is its opening stock, starting from 0.

## Try it

1. Sign in as a Replacement user (or as Admin, who can open every area) and open **Replacement**.
2. On **Body**, tap **+ Recovered**, enter `20`, and confirm. The count goes up by 20 and a green toast appears. The
   **ReplacementLedger** tab in the Sheet gets a new `IN` row.
3. Tap **− Issue**, enter more than the count shows. *Issue* stays disabled.
4. Open **Today's entries** and tap **Undo** on your entry. The count drops back, and the Sheet gets a matching `OUT` row
   whose `reverses` column holds the original entry's ID.

## Phase 4 checklist

- [ ] Variant picker shows your products; the choice is remembered after a refresh
- [ ] + Recovered and − Issue update the count instantly and add rows to ReplacementLedger
- [ ] Issuing more than the stock is impossible
- [ ] Undo works on today's own entries and is recorded as a reversing entry
