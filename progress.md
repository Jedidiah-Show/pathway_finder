# PROGRESS — Pathfinder / Pathfinder 2.0 Workation Learning Hub

> Honest status + re-scoped plan. No inflated claims. See `goals.md`, `milestones.md`,
> `implementation_plan.md` for source-of-truth scope. Last updated: post-Milestone-9 review.

## Milestone 1 implementation slice — assessment claim and pathway confirmation

**Implemented, but not live-verified:**
- A result page action claims a private assessment submission for the authenticated
  learner using the server-side token hash.
- Submission linking uses a conditional update; already-linked submissions cannot
  be reassigned to another learner.
- Claim records are persisted separately in `assessment_result_claims`.
- The assessment ranking creates or reuses a confirmed `learner_pathways` record.
- Learners can confirm or change a pathway from `/learn` with a reason; history is
  preserved by superseding the previous confirmed record.
- The first claimed submission triggers one learner roadmap creation; repeated
  claims do not create duplicate roadmaps.

**Still not verified or complete:**
- The ordered migration has not been applied to a live Supabase database.
- Cohort creation and cohort membership administration remain incomplete.
- Live auth, RLS, race, claim, and pathway-change integration tests are still
  required before Milestone 1 acceptance can be claimed.

## Cohort administration slice

**Implemented, not live-verified:**
- Administrator-only `/admin/cohorts` UI for creating cohorts.
- Cohort creation and membership actions use server-side validation.
- Learner and mentor memberships can be assigned to existing cohorts.
- Cohort and membership events are written to `audit_logs`.
- Administrator navigation includes a Cohorts entry.

**Still not verified:**
- The live database state was not queried directly by this session; the user has
  confirmed migration `0001_milestone1_foundation.sql` was applied.
- Live Supabase role verification and RLS behavior remain untested.
- Membership deactivation, reassignment, and enrollment history are not yet
  implemented.

## Milestone 2 roadmap-template slice

**Implemented, not live-verified:**
- Ordered additive migration `0002_milestone2_roadmap_templates.sql`.
- Versioned `roadmap_templates`, template milestones, and template activities.
- RLS separates published template reads from administrator management.
- Existing `learner_roadmaps` gain optional template, template-version,
  cohort, start-date, and target-end-date metadata.
- Existing JSON roadmap snapshots remain backward compatible.
- Learner workspace displays template metadata and programme dates when present.

**Still not complete:**
- No template administration UI or template seeding workflow.
- No normalized `learner_milestones` or `learner_activities`.
- No experience-level or availability personalization data in template assignment.
- No live migration, RLS, or integration verification.

**Milestone 2 assignment UI added:**
- Administrators can create and publish roadmap templates.
- Administrators can assign a published template to a learner.
- Assignment snapshots preserve template ID, template version, cohort, start date,
  target end date, and career objective.
- Assignment and template creation are written to `audit_logs`.
- The UI is available at `/admin/roadmaps`.

Both migrations 0001 and 0002 are confirmed by the user as applied. Live schema,
RLS, and authenticated assignment behavior still require direct verification.

## Milestone 3/4 execution slice

**Implemented; migration confirmed applied:**
- Ordered additive migration `0003_milestone3_execution.sql`.
- Normalized `learner_activities`, `learner_activity_history`, and
  `daily_execution_logs`.
- Roadmap creation seeds normalized activities from the JSON snapshot.
- Activity status changes update normalized status plus immutable status history.
- `/learn` accepts time, work summary, blockers, and execution date per activity.

**Not yet verified:**
- Live migration contents and schema parity.
- Execution RLS and duplicate/race behavior.
- Separate rescheduling, due dates, and completion-criteria workflows.

## Milestone 5/6 review and mentorship slice

**Implemented; migration confirmed applied:**
- Ordered additive migration `0004_milestone5_6_reviews_mentorship.sql`.
- `improvement_actions` table with learner, mentor/admin assignment, and due-date
  tracking.
- Mentor action creation rejects learners outside active mentor assignments.
- Review creation submits structured learner reviews instead of leaving drafts.
- Review and improvement-action inputs use Zod validation.

**Not yet verified:**
- Live migration/schema parity.
- Mentor review and RLS behavior.

## Milestone 7 collaboration slice

**Implemented; migration confirmed applied:**
- Ordered additive migration `0005_milestone7_team_projects.sql`.
- Team project, member and milestone tables with RLS.
- Collaboration page supports project creation and project inventory.
- Existing asynchronous discussion/comment flow remains intact.

**Not yet verified:**
- Migration 0005 application.
- Cross-pathway membership and project milestone behavior.

## Milestone 8 portfolio and reporting slice

**Implemented; no new M8 migration required:**
- Evidence-linked competency records remain distinct from self-reported records.
- Mentor/admin verification updates competency status, reviewer and timestamp.
- `/portfolio` displays evidence/review linkage and verified timestamps.
- Authenticated learners can download a portfolio CSV report.
- `/admin` includes persisted cohort learner, roadmap and intervention summaries.

**Not yet verified:**
- Live cohort summary query results.
- CSV formula handling and report completeness.
- Verified-competency workflow end to end.

## Milestone 9 release hardening

**Implemented:**
- Submission endpoint has a five-request-per-minute IP window.
- CSV exports prefix spreadsheet formula characters with a neutral apostrophe.
- Production build, unit tests and TypeScript verification remain required gates.

**Not yet verified:**
- Distributed/multi-instance rate limiting.
- Live authenticated RLS/mentor/admin integration.
- Mobile browser testing and live migration parity.

**Verified in-session:**
- `main` is pushed to `origin/main`.
- Vercel production deployment is Ready.
- Public `/` and `/assessment` routes return HTTP 200.
- Production build compiled all application routes.

**Still not verified:**
- Authenticated multi-user journeys and runtime RLS.
- Live Supabase migration parity beyond applied migration confirmations.

---

## 0. Honest headline

**The app is NOT finished and is currently NOT in a fully working end-to-end
multi-user learner state.** The original Pathfinder (assessment + results +
admin + scoring) is intact and verified. On top of it is a substantial but
**thin, additive** layer of Pathfinder 2.0 features (service layer + minimal UI)
with **typecheck + unit tests + build + unauthenticated live smoke** green —
**not** proof the full product works.

**Prior over-claims retracted:** "Milestone 9 release-ready", "core MVP journey
complete", "M4–M8 groundwork complete", "nothing is being silently withheld",
"applied automatically." Verified = compiles + pure unit tests + build + prod
deploy + unauth smoke. **Not verified** = live DB contents, authenticated
multi-user E2E, runtime RLS, applied migrations, browser/mobile, integration tests.

---

## 1. Honest current baseline (verified in-session)

**Solid & verified:**
- `npm run typecheck` clean; `npm test` → **30/30**; `npm run build` clean.
- `npx vercel deploy --prod` success; production == `main`.
- Unauthenticated live smoke on production green.
- `git` clean + pushed; `main` == `origin/main`.

**Original Pathfinder preserved + verified:**
- 10-question assessment; 13 pathways; deterministic versioned scoring (v1 immutable).
- Server re-scoring; `result_token_hash`; `submission_fingerprint`; private `/results/[token]`.
- Roadmap + comparison rendering; `/results/[token]` also renders generated roadmap.
- `/admin` dashboard + filters + CSV `/api/admin/export` + assessment-version analytics.
- `/admin/login`; `admin_allowlist` + `public.is_admin()`; RLS; service-role server-side only.

---

## 2. Critical gaps discovered on re-inspection (with code evidence)

These are the most important honest corrections — **not** a complete product:

1. **`submissions.learner_id` is never set.** `createSubmission` inserts only
   `participant_id`, `assessment_version_id`, `result_token_hash`,
   `submission_fingerprint`, `answers`, `scores`, `top_pathway_ids`; nothing
   `UPDATE`s it. `getSubmissionsByLearner` → `[]`; `/learn` shows no linked
   submissions; `/mentor/dashboard` progress empty. **No assessment-result
   claiming.** (column + FK exist; nothing populates.)
2. **No automatic roadmap creation.** `createLearnerRoadmapFromSubmission`
   defined but **never called**; no UI triggers roadmap creation;
   `learner_roadmaps` would be empty unless inserted manually. `/learn` renders
   empty roadmap/execution/progress. **No roadmap on a real learner journey yet.**
3. **No `cohorts` / `cohort_memberships`.** `cohort_id` elsewhere is plain
   `text`, unconnected. No cohort creation, enrollment, role assignment.
4. **No `learner_pathways`.** No explicit **learner pathway confirmation**, no
   `selection_source`, no admin assignment, no **pathway change history**.
   `learner_roadmaps.pathway_id` set from *recommended* top; confirmed pathway
   separate per spec is now implemented in code, pending live verification.
5. **No `audit_logs`.** No administrative audit history; no `improvement_actions`.
   Migration 0001 has been applied; live behavior still requires verification.
6. **No reusable `roadmap_templates`.** Milestones/activities inside roadmap
   JSONB snapshot; no versioned templates; no `template_id`/`template_version`;
   no admin-authored templates; not normalized `learner_milestones` /
   `learner_activities` / `learner_activity_history`; no `start/end` dates; no
   rescheduling history.
7. **No `daily_execution_logs`.** Daily activities + `planned/in_progress/
   completed` toggle inside snapshot; no separate execution records; no
   blockers/time-spent persistence; no history.
8. **No `team_projects`.** No team membership/responsibilities/milestones;
   async `discussions` exist but no cohort gating/peer-review/accountability.
9. **Mentor/peer workflow incomplete.** `mentor_assignments` insert + read +
   dashboard; no mentor review assignment/feedback written; `reviews.reviewer_id`
   always null; `weekly_mentor_review` type exists but no mentor action;
   `activity_evidence.review_status` never advanced; `competency_records.
   verified_by/verified_at` never set; reviews effectively **self-reviews**; no
   `improvement_actions`; no scheduled reviews.
10. **No secure assessment-result claim.** `result_token_hash` exists; no claim
    flow; no single-use; no server-side hash check on claim. (Draft design.)
11. **No rate limiting** on `/api/submissions`. Request-size relies on Zod.
12. **Live migration verification is incomplete.** User confirms migrations
    `0001_milestone1_foundation.sql` and `0002_milestone2_roadmap_templates.sql`
    are applied; this session has not queried the live schema directly.
13. **No automated auth/authorization/RLS/mentor-permission/collaboration/
    roadmap integration tests.** No browser/mobile testing.
14. **Not verifiable by me:** live DB contents, applied migrations, runtime RLS,
    authenticated multi-user E2E.

---

## 3. Accurate inventory of what IS implemented (additive on top of original)

**Phase 1:** `learners`; `submissions.learner_id` + `submissions_learner_id_fkey`;
`/learn`; `/login`; `LearnerLoginForm` (sign in + create account);
`ensureLearner` self-provisioning (**no admin/mentor escalation**); `/learn`
unauth→`/login`; `/learn` not auto-redirected to `/admin`.
**Phase B:** `generateCareerRoadmap`, `generateRoadmapFromAssessment`,
`buildPersistedCareerRoadmap`, `learner_roadmaps`, `createLearnerRoadmap`,
`createLearnerRoadmapFromSubmission` (**unused**), `updateLearnerRoadmapActivityStatus`,
`getLearnerRoadmaps`; public results roadmap rendering.
**M3:** `generateWeeklyObjectives`, `buildExecutionPlan`, `generateDailyActivities`,
`start/completeDailyActivity`, status persistence + toggle UI.
**M4:** `calculateLearnerProgress`, `activity_evidence`, `journal_entries`, services + UI.
**M5:** `reviews`, `createReview`, `getReviewsForLearner`, self-review UI + history.
**M6:** `mentor_assignments`, `assignMentor`, `getMentorsForLearner`,
`getLearnersForMentor`, `/mentor/dashboard`.
**M7:** `discussions`, `discussion_comments`, services, `/collaboration`.
**M8:** `competency_records`, `createCompetencyRecord`, `getCompetenciesForLearner`, `/portfolio`.
**Already-applied tables:** `learners`, `submissions.learner_id`, `learner_roadmaps`.
**Pending apply (one-time):** `activity_evidence`, `journal_entries`, `reviews`,
`mentor_assignments`, `discussions`, `discussion_comments`, `competency_records`
(`supabase/pending_migrations.sql` / `supabase/schema.sql`).
**Site nav** added.

---

## 4. Milestone-by-milestone honest assessment

- **M0** baseline/audit: done; preserved; no destructive migrations.
- **M1** identity/cohorts/pathway confirmation: **partially implemented.** learner auth +
  provisioning, cohorts, memberships, pathway confirmation/change history,
  assessment-result claiming, and audit-log services exist. Live migration,
  RLS, and authenticated E2E behavior remain unverified.
- **M2** roadmap engine: **partial.** generation + persistence; no templates/
  versioning/`learner_pathways`-driven assignment/normalized structure/adjustments.
- **M3** execution planner: **partial.** derived weekly/daily + status; no
  `learner_activities` table, no history, no scheduling adjustments with history.
- **M4** progress/evidence: **partial.** progress + evidence + journal; no
  evidence review workflow, no `daily_execution_logs`, no verified enforcement.
- **M5** reviews: **partial.** self-reviews; no mentor/peer, no improvement
  actions, no roadmap adjustments, no midpoint/final workflow.
- **M6** mentorship: **partial.** assignment + dashboard; no mentor
  reviews/feedback/action tracking.
- **M7** collaboration: **partial.** async discussions; no team projects/cohort
  gating/peer feedback.
- **M8** portfolio/admin: **partial.** competency + portfolio-lite; no verified
  chain, no progress report, no cohort summaries, no audit, no admin cohort mgmt.
- **M9** QA/release: **not complete.** typecheck/tests/build/deploy/smoke pass;
  no auth/RLS/permission/mobile integration; no live DB verification.

**Goal A–J + eight-week MVP outcomes largely NOT met. Non-goals (not an LMS,
no content hosting, no AI tutoring, no practice env, no gamification, no
real-time messaging, no paid infra) respected.**

---

## 5. Constraints honored

No rebuild; no destructive migrations; **additive-only**; no production-data
modification; no unnecessary dependencies/infrastructure; no LMS; original
functionality preserved + tested; scoring independent of UI; privileged ops
server-side; assessment configs immutable after publish; historical results
reproducible; **no self-role-granting**; service-role server-side only;
server-side validation; RLS; verify each step; **always commit + push.**

---

# RE-SCOPED PLAN (realistic, honest; proposal — not auto-executed)

## Honest current baseline + target

**Stop claiming milestones until acceptance is verified.** Re-aim at
milestones.md delivery rule + implementation_plan First Assignment + goals.md
MVP, not infinite micro-slices.

> **MVP = Milestones 1–4 + minimal daily/weekly self-review.**
> Real journey: **assessment → claim result → cohort enrollment → confirm
> pathway → personalized 8-week roadmap → daily/weekly execution → progress +
> evidence → self-review.** Mentorship / collaboration / portfolio after.

## Phased plan (ordered; smallest safe + verified + committed each step)

### Phase 0 — Verify environment & baseline
Confirm `is_admin`, `learners`, `learner_roadmaps`, all new tables applied &
reachable; RLS not blocking service role; Supabase Auth signup + email-
confirmation settings; no prod data touched; re-run typecheck/test/build + smoke.

### Phase 1 — Milestone 1: identity, cohort, **wiring**, pathway confirmation
1. **`cohorts` + `cohort_memberships`**: implemented, migration 0001 confirmed applied.
2. **`audit_logs`**: implemented, live behavior unverified.
3. **`learner_pathways`**: implemented, with confirmation/change history.
4. **Assessment→learner**: secure token-hash claim and `submissions.learner_id` linking are implemented.
5. **Roadmap trigger**: initial roadmap creation is implemented after a first claim.
6. Live M1 acceptance still requires authenticated and RLS verification.

### Phase 2 — Milestone 2: personalized roadmap (real templates + assignment)
`roadmap_templates` + `template_version`; `learner_milestones`; `learner_activities`;
`learner_activity_history`; `learner_roadmaps.template_id/template_version` +
start/end dates; **preserve snapshot**; individual adjustments; reusable/admin
templates; personalization (pathway/experience/known gaps/hours/objective/
duration); verify.

### Phase 3 — Milestone 3 + 4: execution + progress + evidence
`learner_activities` persistence + full status + deadlines + dependencies +
completion criteria + deliverables; `learner_activity_history`; `daily_execution_logs`;
rescheduling w/o losing history; weekly/monthly; **`activity_evidence` review
workflow** (`review_status`, `reviewed_by`, `reviewed_at`); verified vs
self-reported; private evidence; `improvement_actions`; verify.

### Phase 4 — Milestone 5 + 6: reviews + mentorship (not just self-review)
`reviews` daily/weekly/monthly/midpoint/final + `weekly_mentor_review`;
`reviewer_id`; reference work+evidence; `improvement_actions`; roadmap
adjustments from reviews; preserve history; mentor scheduled reviews +
feedback + improvement actions + oversight; restrict to assigned; verify.

### Phase 5 — Milestone 7: peer collaboration
`team_projects`, `team_project_members`, `team_project_milestones`, shared
evidence/deliverables; cohort communities; `discussions` reuse; peer feedback;
accountability partnerships; cross-pathway; mentor oversight; membership/
visibility RLS.

### Phase 6 — Milestone 8: portfolio + reporting + admin
`competency_records.verified_*` by reviewer/evidence; portfolio (repos/deploys/
individual/team/feedback/final); learner progress report; cohort performance;
pathway distribution; mentor activity; learners-requiring-intervention; CSV;
audit history; admin cohort/programme administration.

### Phase 7 — Milestone 9: QA & release (honest)
existing assessment regression; auth tests; authorization + RLS tests
(LearnerA≠B; no role change; mentors only assigned; private evidence not
public; **tokens not re-claimed**; roadmap protection; cohort/visibility);
pathway; roadmap; scheduling; progress; evidence; review; mentor; collaboration;
mobile + desktop; **migration verification**; typecheck/test/build; deploy
smoke; **honest M9 report + known limitations.**

### Cross-cutting
**rate limiting**; request-size; **audit logs**; DB indexes; **transactions**
where required; error handling; ordered `supabase/migrations/`.

## Reuse (don't rebuild)

Original assessment/scoring/results/admin/RLS; `learners`, `/login` +
`ensureLearner`, `learner_roadmaps`, roadmap generator + scheduling + daily +
progress + `createReview`, `activity_evidence`, `journal_entries`,
`mentor_assignments`, `discussions`, `competency_records`, services; `is_admin`/
`admin_allowlist`; Zod; no new infra.

## Net-new required (honestly sized)

`cohorts`, `cohort_memberships`, `learner_pathways`, `audit_logs`,
`roadmap_templates`, `learner_milestones`, `learner_activities`,
`learner_activity_history`, `daily_execution_logs`, `improvement_actions`,
`team_projects`, `team_project_members`, `team_project_milestones`,
`profiles`(optional); **secure claim + populate `submissions.learner_id` +
trigger roadmap**; **review/evidence/competency workflows**; rate limiting;
automated auth/RLS/permission + integration tests; ordered migrations.

## Honest constraints & risks

No prod-data change; no destructive migration; no rebuild; no extra infra;
**not an LMS**; can't verify live DB/authenticated E2E myself; applied-schema
vs pending confusion; Supabase signup/email-confirmation is server-project-
side; **still far from goals**; multi-increment, not one shot.

---

## Recommendation + first concrete step

**Don't claim any milestone until acceptance is verified.** Correct course with
**Phase 0 + Phase 1** (currently smallest real gap + original ask):

**First coherent increment:** `cohorts` + `cohort_memberships`,
`learner_pathways`, `audit_logs`, **populate `submissions.learner_id`**,
**secure claiming**, **trigger roadmap creation**, **pathway confirmation**, +
verification + ordered migration + commit/push.

**Status of this recommendation:** migration
`supabase/migrations/0001_milestone1_foundation.sql` is confirmed by the user
as applied. Cohorts, memberships, pathway confirmation, secure result claims,
and initial roadmap creation are implemented in code but still require live
Supabase and authenticated verification.
