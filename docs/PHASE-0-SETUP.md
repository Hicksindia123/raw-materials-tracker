# Phase 0: Google Cloud, OAuth and the Sheet

**Goal:** have the accounts, Client ID and spreadsheet ready before any code is written.
**Time:** about 30 minutes. **Done when:** every box in the checklist at the bottom is ticked.

Use the **same Google account** for every step: the Cloud project, the Sheet and (in Phase 1)
the Apps Script. Ideally use a company account that will outlive any one employee.

---

## Step 1: Create the Google Cloud project

1. Go to <https://console.cloud.google.com/>.
2. Click the **project picker** in the top bar, then **New Project**.
3. Name: `raw-materials-tracker`. Organization/Location: leave the default (your company org if you see one).
4. Click **Create**, wait for it to finish, then make sure the new project is **selected** in the top bar.

You do **not** need to enable any APIs or set up billing. Sign-in alone needs neither.

## Step 2: Configure the OAuth consent screen

In the left menu open **APIs & Services → OAuth consent screen**. Newer consoles call this
**Google Auth Platform**. If you see **Get started**, click it.

1. **App information**
   - App name: `Raw Materials Tracker`
   - User support email: your email
2. **Audience**: pick one:
   - **Internal**: choose this if *every* user (Admin, Replacement, Production, Purchase)
     signs in with a company Google Workspace account on your domain. You get no test-user
     list, no 100-user cap and no Google review. **Recommended if it applies.**
   - **External**: choose this if anyone uses a personal Gmail account. Leave the publishing
     status as **Testing**, then under **Audience → Test users → Add users**, add every
     email that will use the app. Only listed emails can sign in while in Testing.
3. **Contact information**: your email. Agree to the policy, then **Create**.
4. **Scopes / Data access**: add nothing. Sign-in uses only the basic `openid`, `email` and
   `profile` scopes, which are allowed by default.

> The consent screen only controls *who Google lets sign in*. Your app's own permissions come
> from the **Users** tab of the Sheet, which the Apps Script checks on every request.
> A user needs to pass both.

## Step 3: Create the OAuth Client ID

1. Go to **APIs & Services → Credentials → + Create credentials → OAuth client ID**
   (in Google Auth Platform: **Clients → + Create client**).
2. Application type: **Web application**.
3. Name: `RMT web`.
4. Under **Authorized JavaScript origins**, add both:
   - `http://localhost:5173`: Vite dev server, for development
   - `https://<your-github-username>.github.io`: the live site (no path, **no trailing slash**)
5. Leave **Authorized redirect URIs empty**. Google Identity Services doesn't need them.
6. Click **Create**.

A dialog shows the **Client ID**, which looks like
`123456789012-abc123def456.apps.googleusercontent.com`.

**Copy the Client ID.** It is public by design: it goes into the React app and the Apps Script,
and it is safe for anyone to see.

### What NOT to do

| Never create or ship | Why |
|---|---|
| The **client secret** shown next to the ID | Not needed for browser sign-in. Don't download the JSON and don't paste it anywhere. |
| A **service account** or its JSON key | It would end up in public JavaScript and give anyone write access to the Sheet. |
| An **API key** | Not needed. The browser never calls Sheets directly. |

If you are unsure about a value, keep it out of the frontend. The only Google value the frontend gets is the Client ID.

## Step 4: Create the Sheet and build the tabs

1. Go to <https://sheets.new> and name the spreadsheet `Raw Materials Tracker DB`.
2. Open **Extensions → Apps Script**. A script editor opens, already bound to this Sheet.
3. Rename the project (top left) to `RMT Backend`.
4. Delete the sample `myFunction` code from `Code.gs`. Leave the file empty for now; Phase 1 fills it.
5. Click **+ → Script** next to *Files*, name the new file `Setup`, and paste in the full
   contents of [`backend/Setup.gs`](../backend/Setup.gs). Press **Ctrl+S** to save.
6. In the function dropdown at the top, select **`setupSheets`**, then click **Run**.
7. Approve the permission prompt: **Review permissions** → choose your account → if you see
   *"Google hasn't verified this app"*, click **Advanced → Go to RMT Backend (unsafe)**.
   This is your own script, so the warning is expected. Then **Allow**.
8. Go back to the Sheet. An alert lists what the script did, and the Sheet now has these 8 tabs:

   `Users · Products · Materials · ReplacementLedger · ProductionCount · Targets · Orders · OrderReceipts`

   Each tab has bold, frozen headers. Dropdowns are set up for `role`, `direction`, `status`
   and `active`. ID and date columns are formatted as plain text, so Sheets won't turn
   `2026-12-24` into a date or `001` into `1`.
9. **You are added to Users as `Admin` automatically.** Add the rest of the team by hand, one row each:

   | email | name | role | active |
   |---|---|---|---|
   | (lower-case email) | Nitin | Purchase | TRUE |
   | … | … | Replacement | TRUE |
   | … | … | Production | TRUE |

   Type emails in **lower case**. The backend compares them in lower case.

10. *(Optional, recommended for testing.)* Select **`seedSampleData`** and click **Run**. This loads
    the 401R worked example from the Build Plan, so Phase 1's shortage calculation can be checked
    against known answers: PCB with Sensor **50**, Body **120**, Tip **150**. Delete these rows before go-live.

The script is safe to run again. It never deletes or overwrites rows that already hold data.

## Step 5: Record your values

Fill these in and keep them handy for Phases 1 and 2. None of them is secret:

| Value | Where it's used | Your value |
|---|---|---|
| OAuth **Client ID** | Apps Script (Phase 1), React `.env` (Phase 2) | |
| GitHub username | OAuth origin, Vite `base` (Phase 9) | |
| GitHub repo name | Vite `base` (Phase 9) | |
| Sheet URL | Reference, backups | |
| Apps Script `/exec` URL | *Created in Phase 1* | |

---

## Phase 0 checklist

- [ ] Cloud project `raw-materials-tracker` created and selected
- [ ] OAuth consent screen configured (Internal, or External + Testing with every user email added)
- [ ] Web-application OAuth Client ID created, with both JavaScript origins
- [ ] Client ID copied. No client secret, service-account key or API key was created or downloaded
- [ ] Sheet created, `setupSheets` run, all 8 tabs present with headers
- [ ] Your email is in **Users** as Admin, and teammates are added with roles
- [ ] *(optional)* `seedSampleData` run

When every box is ticked, Phase 1 can start: the Apps Script backend (`Code.gs`), which is the most important phase.
