# GMHS Layyah — Digital Attendance (Phases 1–2 in progress)

Mobile-first Urdu/English PWA for **گورنمنٹ ماڈل ہائیرسیکنڈری سکول لیہ**, EMIS **32230016**. This branch starts the requested build; it is **not** a claim that all four phases or all acceptance tests are complete.

## Included now

- Supabase username/phone + password login (no user email needed), principal/teacher roles, principal-managed account creation/password reset via Edge Function.
- 32 seeded classes in paper order, editable effective-dated strengths, many-to-many incharge assignments. **9-B and 9-D have no invented strength**: enter actual counts before finalizing a day. Seed teacher names are printable placeholders, **not accounts**; create users and assign them.
- Teacher's own class cards, present/absent entry, percentage, low-attendance prompt, server-enforced cutoff and class ownership. Principal can enter/edit any class on any non-future date; entry is marked and locked; principal can unlock. Audit history is automatic.
- IndexedDB offline attendance outbox (one queued operation per class/date), on-reconnect sync, status strip and cached last-viewed class data. Server RPC rechecks permissions on sync. Conflicts are last **server-accepted** write wins; audit records accepted changes. Failed queue items stay in the outbox.
- Principal daily dashboard, missing list, WhatsApp reminder (where a phone is set), full register, grand totals, blank wet-signature column, Urdu HTML print layout using a bundled Noto Naskh Arabic font (Chrome Print / Save as PDF), XLSX export, principal full XLSX backup, complete/finalize/reopen with revision and audit.
- Phase 2 in progress: principal verification/correction retains the teacher-reported number; teacher sees a correction/visit notice; verified entries lock; holiday/weekend configuration; computed incharge summary and discrepancy report with XLSX/print. Assembly is optional and is off until enabled. A seven-section full-report generator (day/week/month/custom, HTML Print-to-PDF and XLSX) has been added, but pagination, Urdu shaping and exact A4 fit **still need real-device acceptance testing**. Teacher points show unavailable until that workflow exists.

## Set up Supabase

1. On a **new** Supabase project, run `supabase/migrations/001_phase1.sql`, `002_phase2.sql`, then `003_function_privileges.sql` in order. **The connected project `wiokcymxqnopewuyyfhu` already has all three migrations applied and public signup disabled** (checked 11 Dec 2026); do not run them again there. Its local preview uses a gitignored `.env` with the public publishable key only.
2. For a **different new project**, in **Authentication → Users**, use **Add user** to create the first principal with an internal email `principal@users.example.com` and a strong password. Mark it email-confirmed. This email is only an internal login identifier; no actual email needs to be sent or collected. In SQL Editor, create its profile:
   ```sql
   insert into public.profiles(id,username,full_name,designation,role)
   select id,'principal','Principal','Principal','principal'
   from auth.users where email='principal@users.example.com';
   ```
   Confirm that exactly one profile was inserted. The connected project now has a confirmed `principal` Auth account and matching profile. A temporary password was sent as an attachment to the owner's connected Gmail inbox because the sandbox file viewer failed. It is not in Git or chat. Sign in and change it immediately in Settings → Change my password. Never put a service-role key into `.env` or frontend code.
3. Install the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) and deploy the account-management function:
   ```sh
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase functions deploy manage-user
   ```
   Edge Functions have their project's `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` environment variables. Verify they are available in your project. Only an authenticated active principal can call this function; it checks the caller on the server.
4. Copy `.env.example` to `.env` and paste the project's **public anon key** and URL. Run `npm install && npm run dev`. Sign in as `principal` with the password chosen above. In Settings, add teacher accounts and assign classes. Each teacher's username is converted to `<username>@users.example.com` internally; phone numbers may be used as the username. Passwords have a minimum length of 6; use longer, unique passwords in practice.
5. Set the actual enrollment for 9-B and 9-D in Settings. Seed strengths start in 2020; you can add effective-dated changes without rewriting attendance snapshots. Configure school header and cutoff in Settings.

## Deploy static frontend (GitHub Pages)

The included `.github/workflows/pages.yml` runs tests, builds with `BASE_PATH=/gmhslyh/`, and deploys on pushes to `main`. It includes the project URL and a **public publishable** Supabase key (never a service-role key). Enable Pages with **GitHub Actions** as its source in repository Settings → Pages if not already enabled. Expected URL: `https://sheerazautomate.github.io/gmhslyh/`. HTTPS is required for service workers. On another hosting provider, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, run `npm run build`, and publish `dist/`.

## Checks

```sh
npm test
npm run build
```

**Manual end-to-end test with a live Supabase project is still required** before school use: two-class teacher, airplane/reconnect, two accounts trying cross-class RPC/SELECT, SQL audit rows, past-date principal override, Urdu font shaping and **A4 single-page print** on the actual Android Chrome/printer combination. The local tests cover calculation, grouping and discrepancy helpers only; no live Supabase or Android PDF renderer is available in this checkout. Do not treat these as passed acceptance tests yet.

## Operational cautions / next work

- The full report is a print/XLSX implementation, **not yet acceptance-tested**; scoring/approvals/leaderboard and photo/roster workflows are not shipped here. Verification/incharge/holidays also need live security and print tests. The requested teacher-scored/principal-verified points flow is preserved as a requirement; do not default it to principal-only.
- A static PWA cannot run a guaranteed unattended daily backup when the principal's phone is off. The manual principal XLSX backup is present; configure **Supabase automated daily database backups** (or an approved scheduled server backup with retention) separately before deployment. Do not rely solely on downloaded workbooks.
- The app caches signed-in class data on the device for offline use. Use a device lock and log out on shared phones; logout clears that user's local cached rows. Pending entries are intentionally retained for retry and are scoped to the signed-in user, so synchronize before switching users/devices.
- Printing uses browser-native shaping and `window.print()` (Save as PDF / system print), not a hand-drawn PDF library. It needs real-device visual verification, particularly Urdu joining and one-page A4. XLSX exports contain Unicode labels.
- Login uses a reserved example domain internally; disable public sign-up in Supabase Auth. Do not use the internal address for email recovery; principal resets passwords through the management function.
- At present class assignments and settings require an online connection. Offline *attendance* works on dates previously viewed and cached; to enter an uncached historical day while offline, first open it while online. The principal's daily register only shows server-confirmed submissions, not pending local edits.
