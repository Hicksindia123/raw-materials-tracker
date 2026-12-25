# Phase 3: Admin, products, BOM and users

**Goal:** Admin can maintain the product catalog, each variant's bill of materials, and who can use the app.
**Done when:** you can add a variant with its material heads, and add a teammate who can then sign in to their own area.

No backend change was needed. Phase 1 already provides `listProducts`, `listMaterials`, `upsertProduct`, `upsertMaterial`,
`listUsers` and `upsertUser`, and every one of them is restricted to Admin on the server.

## Screens

Admin now has three tabs: **Overview**, **Products & BOM** and **Users** (`#/admin`, `#/admin/products`, `#/admin/users`).

### Products & BOM

- **Left:** products grouped by category. Inactive variants are hidden unless you tick *Show inactive*.
- **Add product:** a category (suggested from the existing ones) and a variant name. Variant names must be unique, and
  **can't be renamed later**, because every stock entry refers to them. To retire one, switch it to *Inactive*.
- **Right:** the selected variant. You can edit its category, switch it on or off, and edit its **bill of materials**:
  - **Material name** and **Units per product** are edited in place. Changes save when you press Enter or click away;
    **Esc** undoes an edit you haven't saved yet.
  - *Units per product* must be more than 0. It's how many of that material one finished unit needs (Tip = 2 in the
    401R example), and it drives the shortage calculation in Phase 6.
  - Materials are switched **Inactive**, never deleted, so stock history stays intact.
  - **Add material** at the bottom of the table.
- The selected variant is part of the URL (`#/admin/products?variant=401R`), so a link opens that variant directly.

### Users

- Search by email or name, and filter by role.
- **Add user:** their Google account email, an optional name, and one role. One person can hold two roles: add the same email again with the other role.
- **Active / Inactive** switches that role's access. Rows are never deleted.
- You can't switch off your own Admin access. The switch is disabled, and the backend refuses it too.
- Names can be edited in place.

**After adding someone,** send them the app link. If your Google consent screen is **External / Testing**, also add them
under *Google Cloud → Google Auth Platform → Audience → Test users*, or Google won't let them sign in. With **Internal**
(company Workspace accounts only) nothing else is needed.

## How edits behave

Every change appears **immediately**, with a green toast when the backend confirms it. If the backend refuses (for example a
duplicate material name, or a lost connection), the change is **rolled back on screen** and a red toast gives the reason.
The backend re-checks the Admin role on every save, so these screens can't be bypassed from the browser.

## Try it

1. **Products & BOM → Add product:** category `Digital Thermometer`, variant `401R` (skip this if you loaded the sample data).
2. Add materials `PCB with Sensor`, `PCB without Sensor`, `Body`, `Body-Cap` (1 each), then `Tip` with **2** units.
3. Change a unit value and press Enter. You should get a green toast, and the **Materials** tab in the Sheet shows the new value.
4. **Users → Add user:** a teammate's email with role **Production**, then ask them to sign in. They should land on
   *Production* and be unable to open `#/admin`.

## Phase 3 checklist

- [ ] A product is added and appears under its category
- [ ] Materials are added, a unit value edited, and one switched inactive (the Sheet reflects each change)
- [ ] A teammate is added and lands on their own role's home after signing in
- [ ] Switching that teammate inactive gives them **No access yet** on their next sign-in
