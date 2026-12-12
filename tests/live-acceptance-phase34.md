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
