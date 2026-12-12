# GMHS Layyah — Digital Attendance (incremental school portal)

Mobile-first Urdu/English PWA for **گورنمنٹ ماڈل ہائیرسیکنڈری سکول لیہ**, EMIS **32230016**. Phases 1–4 have deployable browser workflows, but the original acceptance checklist is **not** fully verified and no native APK has been produced. Use the PWA on HTTPS; do not mistake it for a signed Android package.

## Included now

- Supabase username/phone + password login (no user email needed), principal/teacher roles, principal-managed account creation/password reset via Edge Function.
- 32 seeded classes in paper order, editable effective-dated strengths, many-to-many incharge assignments. **9-B and 9-D have no invented strength**: enter actual counts before finalizing a day. Seed teacher names are printable placeholders, **not accounts**; create users and assign them.
- Teacher's own class cards, present/absent entry, percentage, low-attendance prompt, server-enforced cutoff and class ownership. Principal can enter/edit any class on any non-future date; entry is marked and locked; principal can unlock. Audit history is automatic.
- IndexedDB offline attendance outbox (one queued operation per class/date), on-reconnect sync, status strip and cached last-viewed class data. Server RPC rechecks permissions on sync. Conflicts are last **server-accepted** write wins; audit records accepted changes. Failed queue items stay in the outbox.
- Principal daily dashboard, missing list, WhatsApp reminder (where a phone is set), full register, grand totals, blank wet-signature column, Urdu HTML print layout using a bundled Noto Naskh Arabic font (Chrome Print / Save as PDF), XLSX export, principal full XLSX backup, complete/finalize/reopen with revision and audit.
- Phase 2 in progress: principal verification/correction retains the teacher-reported number; teacher sees a correction/visit notice; verified entries lock; holiday/weekend configuration; computed incharge summary and discrepancy report with XLSX/print. Assembly is optional and is off until enabled. A seven-section full-report generator (day/week/month/custom, HTML Print-to-PDF and XLSX) has been added. Custom ranges can span multiple years. Pagination, Urdu shaping and exact A4 fit **still need real-device acceptance testing**. Teacher points are now available once an approved rule is enabled.

## Added workflows (phases 3–4)

- The principal edits criterion labels, daily/weekly/monthly frequency, maximum, JSON tiers, formula and parameters in Settings. Fifteen **user-named** criteria/maxima are listed: leave is active (monthly 2 minus 1 per leave, floored at 0); scout is seeded disabled (2 per student, 5 required, max 10) because its frequency is only in the inaccessible section 7 of `plan.md`. Other criteria are disabled placeholders until their frequency and paper tiers are confirmed. Do not activate placeholders just because a maximum is listed. Weekly scores use Monday; monthly scores use the first day of the month, selected automatically from the date picker. Teachers score only themselves; principal reviews/adjusts manual scores or rejects submitted scores (formula results cannot be manually overridden), or enters a score only where the teacher has left an item blank. All teaching staff, including subject teachers without a class, appear in the principal's monthly points print/XLSX sheet. Approved points flow into the full report. Correction of a false attendance count never changes points automatically. An audit records score submissions, changes and reviews.
- Principal can mark a class visited and block or unblock attendance edits, even before the teacher submits. Both the UI and the database trigger enforce the block. Same-day teacher edit and principal finalization checks still apply.
- Private per-class student roster (roll/name/active) and optional teacher assembly attendance photo evidence. Teachers can access only assigned classes, and may upload photos only on the day of capture; the principal can access all classes and previous dates. The storage bucket is private with 5 MB JPEG/PNG/WebP limits and 2-minute signed viewing URLs. Do **not** include student faces without consent; a teacher assembly photo is evidence of teacher attendance, not automatic credit for points or a student register. Principal should set consent/retention policy before collecting images.
- This is an installable PWA (Chrome: Add to Home Screen), **not a native APK**. A signed APK requires an Android build/signing environment and a principal-approved package identifier/signing key, neither of which is supplied in this repo. Do not distribute an unsigned or improvised APK.

## Set up Supabase

1. On a **new** Supabase project, run `supabase/migrations/001_phase1.sql`, `002_phase2.sql`, then `003_function_privileges.sql`, `004_points.sql`, `005_rosters_photos.sql`, `006_principal_visits.sql`, `007_evidence_upload_guard.sql`, `008_configurable_scoring.sql`, `009_approved_maxima_placeholders.sql`, and `010_scoring_rule_guard.sql` in order. **The connected project `wiokcymxqnopewuyyfhu` already has all ten migrations applied and public signup disabled** (checked 11 Dec 2026); do not run them again there. Its local preview uses a gitignored `.env` with the public publishable key only.
2. For a **different new project**, in **Authentication → Users**, use **Add user** to create the first principal with an internal email `principal@users.example.com` and a strong password. Mark it email-confirmed. This email is only an internal login identifier; no actual email needs to be sent or collected. In SQL Editor, create its profile:
   ```sql
   insert into public.profiles(id,username,full_name,designation,role)
   select id,'principal','Principal','Principal','principal'
   from auth.users where email='principal@users.example.com';
   ```
   Confirm that exactly one profile was inserted. The connected project has a confirmed `principal` Auth account and matching profile, now created by Supabase Auth Admin API. Sign in and change the initial password immediately in Settings → Change my password. The one-time repair endpoint and its stored hash were removed after the first successful login. Never put a service-role key into `.env` or frontend code.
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

**Manual end-to-end test with a live Supabase project is still required** before school use: two-class teacher, airplane/reconnect, two accounts trying cross-class RPC/SELECT, SQL audit rows, past-date principal override, Urdu font shaping and **A4 single-page print** on the actual Android Chrome/printer combination. The local tests cover calculation, grouping, score-period dates and discrepancy helpers only; no live Supabase or Android PDF renderer is available in this checkout. Do not treat these as passed acceptance tests yet.

## Operational cautions / next work

- The full report and scoring/approval, photo and roster workflows are implemented but **not yet end-to-end acceptance-tested**. Leaderboard is not shown until the principal approves ranking rules. Verification/incharge/holidays and cross-role storage policies need live tests. Only the user-provided maxima and leave/scout parameters were seeded; unknown tiers and frequencies remain unset. No default rubric is invented. Weekly/monthly points are dated by period start; confirm whether the original school policy wants a different period convention. No monthly points cap applies unless the principal enters one in Settings (the cap affects approved totals in reports and the monthly sheet; raw audited entries remain unchanged).
- A static PWA cannot run a guaranteed unattended daily backup when the principal's phone is off. The manual principal XLSX backup includes roster metadata and points audit but **not image blobs**; configure **Supabase automated daily database backups** (or an approved scheduled server backup with retention) separately before deployment. Do not rely solely on downloaded workbooks.
- The app caches signed-in class data on the device for offline use. Use a device lock and log out on shared phones; logout clears that user's local cached rows. Pending entries are intentionally retained for retry and are scoped to the signed-in user, so synchronize before switching users/devices.
- Printing uses browser-native shaping and `window.print()` (Save as PDF / system print), not a hand-drawn PDF library. A synthetic 32-class populated register generated a **single A4 PDF in headless Chromium**, with visibly joined Urdu glyphs; the actual school names, Android Chrome and target printer still need visual verification. Submission timestamps remain in the audit and workbook, not on the wet-signature page. XLSX exports contain Unicode labels.
- Login uses a reserved example domain internally; disable public sign-up in Supabase Auth. Do not use the internal address for email recovery; principal resets passwords through the management function.
- At present class assignments and settings require an online connection. Offline *attendance* works on dates previously viewed and cached; to enter an uncached historical day while offline, first open it while online. The principal's daily register only shows server-confirmed submissions, not pending local edits.

## Remaining decisions / release gates

- Provide the full text of `plan.md` section 7 (the linked `http://plan.md` could not be loaded and no `plan.md` exists in this repository or connected Drive), then confirm actual 9-B and 9-D strengths, remaining rubric tiers/frequencies, teacher list (including subject teachers), consent/retention rules for identifiable student and staff photos, exact assembly workflow, and Android package ID/signing ownership. No assumptions are hard-coded for these.
- Complete a live two-account RLS test for roster, storage, scores and attendance; offline conflict tests on two phones; real Chrome A4 and joined Urdu PDF checks; full report pagination on the target device. The 9 local unit tests and CI build **do not** establish those outcomes.
- Change the principal's temporary password before inviting staff. Offline mode applies to attendance queue only, not points, roster or photo uploads.
