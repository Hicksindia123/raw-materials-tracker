# Phase 6: Shortage dashboard and order generation

**Goal:** Admin sets a production target, sees exactly which materials are short, and sends that list to Purchase.
**Done when:** the dashboard reproduces the Build Plan's worked example and *Send to purchase* creates the orders.

No backend change: this uses `computeShortage`, `setTarget` and `generateOrders` from Phase 1.

## The screen (`#/admin`, the Admin landing tab)

1. **Pick the variant** (remembered for Admin).
2. **Production target:** how many finished units you want to be able to build. Type a whole number and press
   **Set target** / **Update target**. The table recalculates straight away. Each variant has its own target; old targets
   are kept in the **Targets** tab, marked inactive.
3. **The shortage table** lists only the materials that are short, highlighted with a **Short** label. Tick
   **Show all materials** to see every row.

   | Column | Meaning |
   |---|---|
   | Per unit | units per product from the BOM |
   | Required | target × per unit |
   | Replacement | Replacement net stock (Σ recovered − Σ issued) |
   | Production | Production's latest on-hand count |
   | Available | Replacement + Production |
   | On order | already sent to Purchase and not yet handed to production |
   | **To order** | Required − Available − On order, never below 0 |

4. **Recalculate** refreshes the numbers after Replacement or Production record something new.
   The header shows when the numbers were calculated.
5. **Send to purchase** lists what will be ordered and asks for confirmation. **Yes, send to Purchase** creates one
   **New** order per short material in the **Orders** tab. The table then shows those quantities under *On order*, so the
   shortage drops to zero: pressing *Send* again never orders the same thing twice.

When nothing is short you see *"Nothing short right now: you're fully stocked."*

## Check it against the Build Plan

With the sample 401R data (target 400; Replacement 150/220/100/300/300; Production 200/210/180/160/350):

| Material | Required | Available | To order |
|---|---|---|---|
| PCB with Sensor | 400 | 350 | **50** |
| PCB without Sensor | 400 | 430 | 0 |
| Body | 400 | 280 | **120** |
| Body-Cap | 400 | 460 | 0 |
| Tip (2 per unit) | 800 | 650 | **150** |

The dashboard should show **3 materials short: 50 / 120 / 150**. If you've been testing Phases 4–5 on 401R, your numbers will
differ by whatever you recorded.

## Try it

1. Open **Admin** (it now lands on *Shortage*) and pick a variant.
2. Set a target. The short materials appear.
3. **Send to purchase → Yes.** You get *Sent N orders to Purchase*, the **Orders** tab gains N rows with status `New`, and
   the dashboard shows *fully stocked* with those amounts under *On order*.
4. Raise the target. Only the extra shortage shows as *To order*.

## Phase 6 checklist

- [ ] Target saves and the table recalculates
- [ ] Only short materials are shown by default, and *Show all* reveals the rest
- [ ] Numbers match the worked example (or your own data)
- [ ] *Send to purchase* creates New orders; sending again creates nothing new
