# Phase 3–4 manual acceptance checklist (not yet run)

- [ ] Principal changes initial temporary password; creates two teachers, one class incharge, one subject-only.
- [ ] Both teachers appear in the points sheet; teacher A cannot submit for teacher B via RPC; anonymous cannot execute either points RPC.
- [ ] Principal adds rubric; teacher submits 0, then edits pending; principal adjusts and approves; teacher cannot change approved; principal cannot score same item as blank; score audit has before/after rows.
- [ ] Teacher-reported attendance corrected by principal; approved points stay unchanged.
- [ ] Same week / month date selections map to same score; print and Excel include all active teaching staff with approved-only totals.
- [ ] Principal marks a visit before attendance and teacher submission is blocked by database; unlock permits only a same-day teacher entry; finalized day cannot change visit state.
- [ ] Teacher A cannot read/update another class roster or view its signed images; anonymous cannot list private bucket; principal can see all; uploads reject non-image, oversize and non-today teacher paths.
- [ ] Photo contains only consented adults and is treated as evidence, never automatic points or student attendance.
- [ ] Android Chrome Add to Home Screen works; airplane mode attendance sync tested; points/photo/roster require connectivity.
- [ ] Actual Android print preview has joined RTL Urdu and an A4 register; long-range report pages do not clip; confirm backup/restore and separate image retention.

## Approved rubric clarification (pending section 7 source)

- [ ] Scout frequency verified against section 7 before enabling; 0–5 student input computes 0–10 by 2s; server rejects 6 and non-integers.
- [ ] Leave once per month: 0→2, 1→1, 2→0, 3+→0; no negative scores; principal can edit starting points/deduction.
- [ ] Remaining 13 user-named criteria have disabled placeholders; enter paper tiers and unspecified frequency from section 7, then enable only approved rows. Enrollment remains uncapped per-entry, with 3-per-student parameter pending tier confirmation.
- [ ] Monthly cap empty means none; if configured, apply per calendar month to approved report totals without rewriting raw scores or audit.

## Section 7 paper-sheet checks (not yet run on real staff accounts)

- [ ] 15 criteria + Remarks appear in each teacher's monthly sheet; no duplicated dates; weekend/holiday rows omitted except explicit working override.
- [ ] Student attendance 79/80/89/90% maps to 0/1/1/2; multi-class average versus weighted total matches setting. Principal correction retains original point basis.
- [ ] Complete uniform 69/70/80/90% maps to 0/1/2/3; result file 89/90/100% maps to 0/2/5; donation 999/1000/5000/10000 maps to 0/1/5/10.
- [ ] Enrollment 0/5/6/10/11 students maps to 0/5/12/20/33, without a per-entry maximum. Principal can edit tier thresholds and rates.
- [ ] Weekly/monthly values appear once on their first working day; across a month boundary the weekly value belongs to the month of its Monday.
- [ ] Two extra duties on the same day create two separate audited one-point events; retrying the same event UUID creates no duplicate. Result file can switch to per-update mode.
- [ ] Principal can edit Remarks, review pending items and export the selected teacher's sheet to landscape PDF and XLSX. Teacher cannot edit the read-only sheet or another teacher's entries.
- [ ] With ranking disabled, a teacher cannot call points_leaderboard; with it enabled, aggregates display but no other teacher's raw entries are exposed.
- [ ] Scout-uniform score is available each working day (principal-confirmed frequency); 0–5 eligible students score 0, 2, 4, 6, 8, 10; principal can adjust rules without overriding prior audited results.

## Daily visit override (migration 020; not yet live role-tested)

- [ ] Teacher and principal can each record every nonautomatic criterion for each working day. Extra duties remain separate per-duty events on that day. Student attendance is still derived from the class register.
- [ ] Principal visit lock for a subject teacher without a class blocks that teacher's points; assigned-class visit lock blocks attendance and points. Teacher same-day pending edits work until locked.
- [ ] Principal records first → teacher cannot edit; teacher records first → principal can correct with old value, actor and timestamp visible in points/attendance audit. Principal correction of student attendance retains the teacher-reported count as automatic attendance-points basis.
- [ ] Principal-observed extra duty can be approved or rejected after a teacher submission; both versions are auditable.
- [ ] Month sheet, leaderboard and full report agree on approved daily totals; no implicit monthly cap. A finalized date rejects visit edits until reopened.
- [ ] Daily zero-leave entries score 2 **per day** as explicitly selected; compare with the former monthly policy before actual school use.

## Principal account creation (repair deployed; requires principal browser check)

- [ ] From Pages as an active principal, create a teacher with a unique username and a private password. Browser OPTIONS responds 204 with the correct CORS origin; POST succeeds; created profile appears in Settings; teacher can sign in and has no principal permissions.
- [ ] Anonymous or teacher bearer tokens cannot create/reset users. Duplicate username and weak password show helpful errors without displaying or logging the password. Public signup remains disabled.
- [ ] If creation succeeded but refreshing the profile list fails, the page says account **was created**; do not retry the same username blindly.
