# PROGRESS - Pathfinder 2.1 Phase 0 Reconciliation

Last reconciled against repository source: December 3, 2026.

## Pathfinder 2.1 objective

Pathfinder 2.1 is a daily career-development driver and review engine. It is not
an LMS. The implementation must connect career objectives, competencies, dated
activities, projects, evidence, reviews and next actions.

## Verified implementation status

### Preserved and verified

- Existing 10-question assessment and 13 pathway definitions remain intact.
- Versioned assessment scoring is deterministic and unit tested.
- Private result links remain backed by stored token hashes.
- Supabase Auth, learner profiles and the existing administrator allowlist remain
  implemented.
- The existing learner JSON roadmap snapshot and execution activity status UI remain
  backward compatible.
- Existing evidence, journal, review, mentor assignment, discussion and competency
  services remain additive.
- Unit tests, typecheck and production build are used as release gates.

### Implemented, but requiring live verification

- Ordered migrations `0001` through `0005` were confirmed applied by the owner.
- Learner and cohort foundation from `0001`.
- Roadmap template metadata and learner assignment metadata from `0002`.
- Normalized learner activities, status history and daily logs from `0003`.
- Improvement actions and mentorship workflow foundation from `0004`.
- Team project, member and milestone foundation from `0005`.
- `/learn`, `/mentor/dashboard`, `/portfolio`, `/admin/cohorts`,
  `/admin/roadmaps`, and `/collaboration` routes are present.

## Phase 0 security remediation

### Fixed in this reconciliation

- `/learn` mutation actions now retrieve the authenticated Supabase user.
- Learner mutations derive the learner record from `auth_user_id`.
- Form-supplied learner IDs are no longer used as an authorization identity.
- Evidence, journal and review helpers verify that optional linked activities
  belong to the resolved learner.
- Roadmap status updates require ownership of the roadmap and learner.
- Mentor evidence, improvement actions and competency verification use active
  assignment or administrator checks.
- Collaboration reads use explicit authorization-aware service helpers for public,
  authored and project-member content.

### Remaining live-security verification

- Live RLS enforcement for Learner A / Learner B isolation.
- Authenticated mentor access for assigned and unassigned learners.
- Admin allowlist behavior for privileged mutations.
- Race behavior for result claims and roadmap assignment.
- Multi-instance submission rate limiting.

## Migration reconciliation

| Migration | Repository purpose | Schema parity | Live verification |
|---|---|---|---|
| `0001_milestone1_foundation.sql` | cohorts, memberships, learner pathways, audit logs, result claims | Present in source | Confirmed applied; RLS/runtime not verified |
| `0002_milestone2_roadmap_templates.sql` | template metadata, milestones, activities, roadmap assignment fields | Present in source | Confirmed applied; assignment contents not verified |
| `0003_milestone3_execution.sql` | normalized activities, activity history, daily execution logs | Present in source | Confirmed applied; live RLS/runtime not verified |
| `0004_milestone5_6_reviews_mentorship.sql` | improvement actions and mentor policies | Present in source | Confirmed applied; live RLS/runtime not verified |
| `0005_milestone7_team_projects.sql` | team projects, members and milestones | Present in source | Confirmed applied; live RLS/runtime not verified |
| `0006_phase1_roadmap_hierarchy.sql` | normalized roadmap template hierarchy | Present in source | Confirmed applied; live hierarchy assignment not verified |
| `0007_phase1_learner_projects.sql` | learner monthly, weekly, capstone projects and milestones | Present in source | Confirmed applied; live conversion not verified |
| `0008_phase1_daily_scheduling.sql` | scheduled dates, dependencies and reschedule history | Present in source | Confirmed applied; live date/dependency behavior not verified |
| `0009_phase1_review_outputs.sql` | review summaries, evidence gaps and recommendations | Present in source | Confirmed applied; live recommendation behavior not verified |
| `0010_phase3_project_evidence.sql` | project evidence and review records | Present in source | **Confirmed applied by owner; runtime/RLS not independently verified** |
| `0011_phase3_atomic_project_reviews.sql` | capstone-milestone evidence, acceptance results and atomic mentor review | Present in source | **Confirmed applied by owner; runtime/RLS not independently verified** |
| `0012_phase3_activity_project_links.sql` | daily activity → weekly project → monthly/capstone links, same-roadmap guards | Present in source | Ordered apply + trigger logic verified on local PostgreSQL 17 scratch DB; **confirmed applied by owner; live RLS/runtime not independently verified** |
| `0013_phase4_review_integrity.sql` | unique scheduled review per learner + type + period (partial unique index) | Present in source | Ordered apply + duplicate rejection verified on local PostgreSQL 17 scratch DB; **confirmed applied by owner; live runtime not independently verified** |
| `0015_phase7_team_project_feedback.sql` | `team_project_feedback` + RLS membership + peer review | Present in source | **confirmed applied by owner; live RLS/runtime not independently verified** |
| `0016_learner_scheduling_preferences.sql` | `learner_preferences` + RLS + calendar scheduling fields | Present in source | **confirmed applied by owner; live runtime not independently verified** |
| `0014_phase5_notifications.sql` | `notifications`, `notification_preferences`, `notification_deliveries` + RLS + idempotency + read-only column grant | Present in source | Ordered apply + idempotency verified on local PostgreSQL 17 scratch DB; **confirmed applied by owner; live RLS/runtime not independently verified** |

No migration in this reconciliation is destructive. Existing assessment,
roadmap and execution records are preserved.

## Current known gaps

Phase 1 blockers previously listed here are resolved in code: published template
hierarchy is loaded, snapshotted and converted into normalized learner
activities and projects; `/admin/roadmaps` authors full hierarchical content;
and a Today-first learner workspace exists. `generateCareerRoadmap()`,
`generateWeeklyObjectives()` and `generateDailyActivities()` remain only as a
deterministic fallback/draft generator; `assignRoadmapTemplate()` uses them
solely to populate the legacy JSON `roadmap` field for backward compatibility,
not as a substitute for template-driven assignment. Remaining gaps, in
milestone order:

1. Review engine (Milestone 4 / Phase 4): deterministic daily `synthesizeReview()`
   plus scheduled weekly/monthly `synthesizePeriodReview()` + `createScheduledReview()`
   with duplicate prevention (app + migration 0013) and recommendation conversion
   exist; mentor-verified review synthesis, review-period UI completeness and live
   verification remain incomplete.
2. Notifications (Milestone 6 / Phase 5): notification core implemented (migration `0014` applied); see Phase 5 section.
3. AI-assisted daily driver and reviewer (Milestone 5 / Phase 6): provider-
   independent AI layer with deterministic human-reviewed fallback implemented;
   no live AI provider configured; see Phase 6 section.
4. Mentor and peer review improvements (Milestone 7 / Phase 7): mentor queue,
   real progress, secured assignMentor, team project feedback/peer review +
   notifications implemented (migration 0015); live verification pending.
5. Milestone 8 dashboards and reporting: admin integrated reporting + learner/m
   entor surfaces implemented; live verification pending.

## Phase 1 preparation

Phase 1 should add normalized template hierarchy data and assignment conversion:

```text
Roadmap template
  -> competencies
  -> monthly outcomes
     -> monthly projects
        -> weekly objectives
           -> weekly projects/deliverables
              -> dated daily activities
  -> capstone
     -> capstone milestones
        -> evidence requirements
        -> review checkpoints
```

Assignment must copy a published immutable template version into a learner
roadmap snapshot, create normalized individual activities and projects, preserve
historical template identity, and schedule dates only after the learner's
programme start, duration and availability are known.

## Phase 1 implementation status

**Implemented for review:**
- `0006_phase1_roadmap_hierarchy.sql` adds competencies, monthly outcomes/projects,
  weekly objectives/projects, daily activities and capstone milestones.
- Hierarchy rows include published-template and administrator RLS policies.
- `/admin/roadmaps` accepts and validates complete hierarchy JSON.
- Template authoring persists monthly/weekly project deliverables and acceptance
  criteria, capstone acceptance/evidence requirements, and numbered capstone
  milestone definitions.
- Published templates reject in-place hierarchy edits.
- Published assignments load and snapshot the complete hierarchy.
- New assignments seed normalized dated learner activities from template data.
- Legacy JSON roadmap assignments remain backward compatible.
- Migration `0007_phase1_learner_projects.sql` creates learner monthly, weekly
  and capstone project records with RLS and milestone relationships.
- Assignment seeds learner project records from the published hierarchy snapshot.
- `/learn` displays monthly, weekly and capstone project counts.

**Not yet verified:**
- Migrations 0006 and 0007 are confirmed applied; live hierarchy and project
  integration remain unverified.
- Real hierarchy authoring and assignment integration.
- Monthly/weekly/capstone project conversion into first-class records.

## Calendar-aware daily scheduling

**Implemented; migration confirmed applied:**
- `0008_phase1_daily_scheduling.sql` adds scheduled dates, priority, original due
  dates, dependencies, blocked state and reschedule history.
- `/learn` displays Today, overdue and upcoming activities.
- Learner rescheduling writes immutable reschedule history.

**Not yet verified:**
- Local-date scheduling and timezone behavior.

## Review engine output slice

**Implemented; migration confirmed applied:**
- `0009_phase1_review_outputs.sql` adds generated summaries, evidence gaps,
  missed objectives and persisted recommendation records.
- `synthesizeReview()` derives planned-versus-actual outcomes from activities,
  execution logs and evidence.
- Review creation persists a non-AI generated summary and recommendation rows.
- `/learn` shows pending review recommendations in the Today surface.

**Not yet verified:**
- Recommendation conversion and mentor-review synthesis.

## Today dashboard slice

**Implemented:**
- Dedicated `/today` route for current, overdue and upcoming work.
- Owned server actions for status, priority, blocking and rescheduling.
- Existing `learner_activity_reschedules` and scheduling fields are used.
- Main navigation includes the Today-first route.

**Not yet verified:**
- Local timezone/date behavior.
- Live dependency blocking.
- Next-recommended-action ranking.

## Evidence-ranked next actions

**Implemented:**
- Today ranking prioritizes blocked and overdue work.
- Evidence gaps reduce rank and remain visible as next actions.
- Today displays monthly, weekly and capstone project counts.

**Not yet verified:**
- Live evidence-gap ranking.
- Project-context linkage to individual activities.

## Activity dependency enforcement

**Implemented:**
- Completion of normalized learner activities verifies prerequisite IDs.
- Missing dependencies block completion without overwriting roadmap status.
- Dependencies are restricted to activities in the same roadmap.
- Pure dependency tests cover completed and unmet prerequisites.

**Not yet verified:**
- Live schema behavior for JSON dependency arrays.
- Cross-roadmap and cyclic dependency edge cases.

## Phase 3 project progression and capstone review

**Implemented; required migrations are confirmed applied:**
- `0010_phase3_project_evidence.sql` adds project evidence and review records.
- `0011_phase3_atomic_project_reviews.sql` records acceptance-criteria results,
  adds capstone-milestone evidence/reviews, and makes review persistence and
  project status updates atomic.
- Learners can submit URL-backed evidence against weekly/monthly/capstone
  projects and individual capstone milestones. Upload storage is not implemented.
- Evidence submission verifies the authenticated learner, owned roadmap,
  project/milestone owner and roadmap relationship. Learner-submitted IDs are
  never used as the authorization identity.
- Mentor review verifies administrator allowlisting or an active assignment to
  the target learner, then confirms the referenced project belongs to that learner.
- Mentors submit strengths, gaps, blockers, actionable feedback, next actions
  and criterion results. Verification is rejected unless all configured criteria
  are checked and a URL-backed or stored evidence record exists.
- The learner and mentor workspaces show capstone milestones, submitted evidence
  and latest review status/feedback.
- Migration `0012_phase3_activity_project_links.sql` adds same-roadmap-constrained
  links from daily activities to weekly projects and from weekly projects to
  monthly projects and the capstone. Template assignment populates these links,
  and Today displays the related project context.
- Team projects remain outside these learner-roadmap evidence/review actions;
  they require a separate membership-aware workflow.

**Not yet verified / remaining risks:**
- Live evidence/review RLS, mentor/admin authorization and multi-user isolation
  still require verification against the Supabase project.
- Migration `0012` is confirmed applied; live RLS/runtime not independently
  verified against the Supabase project.
- Evidence is link-only until a storage upload flow and storage policies exist.

## Phase 4 review engine slice (Milestone 4)

**Implemented; migration `0013` pending owner application:**

- `src/lib/reviews/period.ts` — deterministic `synthesizePeriodReview()` for
  scheduled weekly/monthly reviews; explicit ISO-week (Mon–Sun) and calendar
  month periods; `previousPeriod()`; activity filtered to the explicit period.
- Review integrity: output separates learner self-reported completion
  (`selfReportedCount`), evidence submission (`evidenceBackedCount`,
  `evidenceGaps`) and mentor verification (`mentorVerifiedCount`); nothing is
  upgraded to verified; `ai_assisted` stays `false`; human/mentor review
  remains separate; objective achievement derived only from persisted status
  or completed linked work, never assumed.
- `createScheduledReview()` — owned server-side creation of scheduled weekly
  (`weekly_self_review`) / monthly (`monthly_review`) reviews from persisted
  `learner_activities`, `daily_execution_logs`, `activity_evidence`, weekly
  and monthly projects; explicit period; persisted `generated_summary`,
  `evidence_gaps`, `missed_objectives`, `recommended_activities` and
  `review_recommendations` rows.
- Duplicate prevention: `findReviewForPeriod()` app check +
  `0013_phase4_review_integrity.sql` partial unique index
  `(learner_id, review_type, period_start, period_end)`; null-period reviews
  unaffected. Verified on local PostgreSQL 17.
- `/today` adds owned "Scheduled reviews" actions (generate last week's /
  last month's review); identity re-derived from session.
- Review recommendation → scheduled activity conversion remains via
  `updateReviewRecommendation(..., 'converted')`.

**Correctness fixes (review integrity):**
- `synthesizeReview()` evidence matching: `activity_evidence.activity_id`
  references `learner_activities.external_activity_id` (text), not
  `learner_activities.id`; `createReview()` and `createScheduledReview()`
  normalize external ids to activity ids before computing `evidenceGaps`.
  Previously evidence-backed completed work was always reported as an
  evidence gap.
- Today evidence-gap ranking: `rankNextActivities()` now matches
  `externalActivityId` as well as `id`; `/today` passes
  `external_activity_id`. Previously the evidence-gap signal never matched.
- `submitReview` server action now validates input with `reviewSchema`
  (auth still enforced; learner identity derived from session).

**Tests added:** `src/lib/reviews/period.test.ts` (period math, integrity
separation, objective derivation, blockers/recommendations). Full suite:
12 files, 68 tests passing; typecheck clean; production build succeeds.

**Not yet verified:** live scheduled-review creation against Supabase; RLS on
`reviews`/`review_recommendations`; mentor-verified review synthesis;
weekly/monthly reminder scheduling (Milestone 6); AI-assisted review
(Milestone 5). Migration `0013` is confirmed applied; pre-existing duplicate
scheduled reviews were not re-verified against the live project.

## Phase 5 notifications and accountability (Milestone 6)

**Implemented; migration `0014` confirmed applied by owner:**

- `0014_phase5_notifications.sql` — `notifications`, `notification_preferences`,
  `notification_deliveries`; RLS (owned reads; users may only flip `read_at`
  via column grant; deliveries server-managed); unique `idempotency_key`;
  ordered additive. Verified on local PostgreSQL 17.
- `src/lib/notifications/` — event types (all Milestone-6 events);
  `generateReminderCandidates()` pure scheduler producing `daily_plan_reminder`,
  `end_of_day_review_due`, `weekly_review_due`, `monthly_review_due`,
  `activity_due_soon`, `activity_overdue`; IANA timezone via `Intl`; quiet
  hours incl. overnight; per-category + channel preference filtering; stable
  idempotency keys (no duplicate reminders; overdue not repeatedly resent).
- Service layer — idempotent `createNotification` (upsert ignore-duplicates),
  list/unread count, `markNotificationRead`/`markAllNotificationsRead`
  (ownership enforced), `getNotificationPreferences`/`updateNotificationPreferences`,
  `notification_deliveries` logging, email `retryFailedEmails` with attempt
  cap + exponential backoff, `dispatchCandidates` (in-app always persisted;
  email never blocks in-app).
- Email — vendor-independent `EmailProvider`; `NoopEmailProvider` default
  (unconfigured => email skipped, in-app unaffected); **native
  `ResendEmailProvider`** (`EMAIL_PROVIDER=resend`, `RESEND_API_KEY`,
  `EMAIL_FROM`, optional `RESEND_API_URL`); `WebhookEmailProvider`
  (env-configured relay, token from env); email previews never include private
  evidence/review content; recipient email resolved server-side, never logged;
  sender must be verified on provider.
- Protected scheduler `/api/cron/notifications` (GET+POST) — server-only
  `CRON_SECRET` (`Authorization: Bearer` / `x-cron-secret`); per-learner
  timezone; respects preferences + quiet hours; generates from real
  `learner_activities`; idempotent; batch-limited; retries failed email;
  writes `audit_logs` run summary. Unauthorized => 401. Vercel Cron-compatible.
- In-app notification centre `/notifications` — list, unread badge count,
  mark read / mark all read, deep links, preferences form; owned server
  actions; nav link added.
- Event hooks — `improvement_action_assigned` (on `createImprovementAction`),
  `evidence_needs_improvement` (on `reviewEvidence` requires_improvement).
  Notification failure never blocks core workflow.
  Notifications contain no private evidence/review bodies.
- `.env.example` documents `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`, `EMAIL_*`.

**Tests added:** `schedule.test.ts` (timezone, quiet hours, category gating,
daily/weekly/overdue keys, due-soon, completed ignored, filtering). Suite:
13 files, 79 tests; typecheck + build pass.

**Not yet verified / remaining:** live scheduler run against Supabase; live
RLS; actual email delivery (no provider configured); event hooks for
`mentor_feedback_received`, `project_milestone_due`, `project_assignment_received`,
`project_update_received`, `daily_plan_available` are defined + supported but
not yet emitted at every source; weekly/monthly review due does not yet check
whether the review already exists. Migration `0014` is confirmed applied.

## Deployment

Committed and pushed `main`; production deploy to `https://pathwayfinder.vercel.app`.
Vercel Cron `/api/cron/notifications` daily (`0 0 * * *`, Hobby limit; Pro can
run more frequently); `CRON_SECRET` + `NEXT_PUBLIC_APP_URL` set on Vercel;
unauthorized invocation returns 401 (verified). `AI_*`/`EMAIL_*` provider vars
not set (deterministic fallback / noop email). Supabase env pre-existing.
Migration 0013 + 0014 applied by owner; applied migrations not re-verified live.

## Live smoke (production, 2026-12-03)

- AI `/api/ai/smoke`: `providerName=chain`, `source=ai`,
  `formallyVerified=false` — Gemini → Groq chain returned schema-valid output.
- Scheduler `/api/cron/notifications`: `ok=true`, `processed=2`, `created=2`
  in-app notifications; `emailed=0` (email_enabled defaults false).
- Email `/api/notifications/test-email`: `providerName=resend`, reached
  Resend; `ok=false` 403 sender domain `pathwayfinder.vercel.app` not verified
  (cannot verify a Vercel-hosted domain in Resend).
- `EMAIL_FROM` set to `Pathfinder <onboarding@resend.dev>` (Resend test mode;
  test recipient must be the Resend account email) until a paid, verified
  sending domain is added.
- Email `/api/notifications/test-email` after switch: `providerName=resend`,
  `ok=true`, `providerMessageId=01a23ddb-3a6a-7b63-9262-5cd5d32f3f79`,
  `error=null`. **Email end-to-end verified in Resend test mode.**
  Scheduler `emailed>0` not yet observed (requires `email_enabled=true`).
Browser push deferred per plan.

## Phase 6 AI-assisted daily driver and reviewer (Milestone 5)

**Implemented; no live AI provider configured; deterministic fallback default:**

- `src/lib/ai/` provider-independent server-side AI layer.
- `AiProvider` interface; `NoopAiProvider` (no provider => fallback);
  `HttpAiProvider` (generic JSON adapter; `AI_PROVIDER=http`, `AI_API_URL`,
  `AI_API_KEY`, `AI_MODEL` from env; no vendor hardcoded); `createAiProvider`.
- `runAiTask()` — call provider, **validate output against Zod schema**, on any
  error/invalid output run deterministic `fallback()`; source =
  `ai` | `deterministic_fallback`. Structured outputs schema-constrained.
- `AiAssistant` capabilities (Milestone-5 set): `explainActivity`,
  `breakDownActivity`, `explainAcceptanceCriteria`, `summarizeExecution`,
  `identifyRecurringBlockers`, `draftDailyReview`, `draftWeeklyReview`
  (reuse deterministic `synthesizeReview`/`synthesizePeriodReview`),
  `suggestCorrectiveActions`, `recommendScheduleAdjustments`.
- **Grounded:** only minimum authorized context passed; never invents completed
  work/evidence; never claims to inspect inaccessible external repositories or
  applications; repository review would require separate authorized repo access.
- **Honesty + safety:** every output labelled `aiGeneratedAssistance: true`,
  `formallyVerified: false`, `source`; provider cannot inject `formallyVerified`
  (schema strips unknown + label applied after); **AI never marks work
  verified**; **AI never modifies published roadmap** (suggestions only);
  corrective actions map to `review_recommendations` types; recommendation
  acceptance remains the existing human `updateReviewRecommendation` flow;
  mentor/formal evaluation separate. **Deterministic human-reviewed fallback**
  whenever AI unavailable/invalid.
- `reviews.ai_assisted` honest flag; `createReview(..., aiAssisted?)`; scheduled
  deterministic reviews set `false`.
- `POST /api/ai/explain-activity` — authenticated, Zod-validated, read-only,
  returns labelled assistance; no side effects. `.env.example` documents `AI_*`.
- Corrective-action suggestions reuse review recommendations; why-recommendations
  (rationale) included.

**Tests added:** `service.test.ts` (schema validation, fallback, provider
throw, noop, labelling, cannot-mark-verified, grounding, no invented work).
Suite: 15 files, 93 tests; typecheck + build pass.

**Hardened:** `HttpAiProvider` timeout (`AI_TIMEOUT_MS`, default 20s) + one
retry then deterministic fallback; factual review counts always computed
deterministically — AI may only add validated `narrativeSummary` /
`improvementSuggestions`, cannot alter facts or inject `formallyVerified`;
`draftDailyReview`/`draftWeeklyReview` attempt provider + schema then fallback.
Tests: `provider.test.ts`, narrative non-injection.

**Not yet verified:** live AI provider end-to-end; no provider credentials;
AI-assisted review persistence with `ai_assisted=true` not exercised live.

## Phase 7 mentor & peer review (Milestone 7)

**Implemented; migration `0015` confirmed applied by owner:**

- `0015_phase7_team_project_feedback.sql` — `team_project_feedback`; RLS
  members read/add; author-only edit/delete; author=`auth.uid()`; target
  membership not required for self-feedback; kind `feedback`|`peer_review`;
  rating 1-5. Additive.
- **Security fix:** `assignMentor` now requires an authenticated administrator
  (`assignedByAuthUserId` + `isAdminEmail`); no form learner-id authz; previously
  it had no check. Learners cannot grant mentor permissions.
- **Real mentor progress:** `getLearnersForMentor` no longer reports fake
  `completionPercent:100`; returns persisted `totalActivities`,
  `completedActivities`, `blockedActivities`, `overdueActivities`,
  `completionFraction` (scheduled work done; NOT competence).
- **Mentor review queue:** `getMentorReviewQueue(mentorId)` across active
  assigned learners only — pending evidence, submitted weekly/monthly/capstone
  + milestones, open improvement actions, overdue/blocked. `/mentor/dashboard`
  renders it. Existing dashboard independently uses `calculateLearnerProgress`.
- **Mentor authorization preserved:** `reviewLearnerProject` (active assignment
  or admin + project-owned + verification gate); `reviewEvidence`;
  `createImprovementAction`; `assertMentorOrAdmin`; `assertProjectReviewAccess`.
- **Peer review + team feedback:** `submitTeamProjectFeedback` (membership
  checked; admin override; peer can't self-target; rating) + `getTeamProjectFeedback`
  (membership); `/collaboration` form; kind feedback/peer_review.
- **Review notifications:** `mentor_feedback_received` on project review +
  evidence reviewed; `evidence_needs_improvement`; `improvement_action_assigned`;
  `project_update_received` on team feedback; notification failure never blocks.
- **Improvement actions** preserved + notify; recommendation→activity conversion
  preserved; review history preserved; feedback tied to activity/project.

**Not yet verified:** live migration `0015`; live RLS; peer-review notifications
end-to-end; `project_assignment_received`/`project_milestone_due` emission;
live `emailed>0` scheduler observation. Suite 16/103; typecheck + build pass.

## Phase 8 integrated dashboards and reporting (Milestone 8)

**Implemented; no migration; read-only:**

- `getNotificationDeliveryHealth()` — notification + unread counts; delivery
  `channel:status` breakdown; failed/retrying email. Persisted; server-only.
- `getProjectProgressSummary()` — monthly/weekly/capstone/capstone-milestone/
  team counts by persisted `status`. **No arbitrary %.**
- `getReviewCompletionSummary()` — `reviews` by type; `project_review_records`
  by status; capstone-milestone split; pending recommendations; verified count.
- `/admin` renders integrated reporting alongside existing paginated
  `getAdminSnapshot` (pages 1000s; byExperience/byAvailability/byFirstChoice
  pathway distribution; cohort summaries; **admin-only** route guard) +
  notification health + project + review. `Promise.allSettled` so a failing
  panel doesn't blank the dashboard.
- **Learner** `/today` + `/learn` integrated; `/today` adds unread-notifications
  badge + pending reviews + next action + project/capstone context.
- **Mentor** `/mentor/dashboard` + review queue (Phase 7).
- **Authorization:** admin reporting on protected admin route; counts from
  persisted records; no cross-learner leakage; efficient `head` counts +
  `limit`s; **not live-verified**. Scheduled-review duplication etc unaffected.

**Not yet verified:** live counts on Supabase; full pagination beyond `limit`
on status breakdowns (counts use `head`); Milestone-9 QA pending.

## Journey reconciliation (user foundation, 2026-12-08)

**Gap found & fixed.** Confirmed in source that `confirmPathway` previously only
inserted `learner_pathways`; **no roadmap was created** in the learner journey
(`createLearnerRoadmap` only reachable via admin `assignRoadmapTemplate`; the
`/results` `generateRoadmapFromAssessment` output is an unpersisted preview;
the in-page `/learn` daily list renders the legacy 2-milestone JSON snapshot,
not the full normalized template schedule). Also found **no draft→published
transition** for roadmap templates (`createRoadmapTemplate(status='published')`
+ `addRoadmapTemplateHierarchy` rejected; `addRoadmapTemplateHierarchy` rejects
published; no publish action/API), so published complete templates could not be
created in-app.

**Added:**
- `ensureLearnerRoadmap()` — called after `confirmLearnerPathway`; prefers
  highest-version **published** template for the pathway; otherwise creates +
  publishes a **complete generated** template version + assigns it; never
  overwrites an existing roadmap; server-derived `auth_user_id`; `start_date`
  today. Fallback generated template, NOT verified course content.
- `publishRoadmapTemplate()` + admin-only semantics; verifies completeness
  (competencies, monthly outcomes, weekly objectives, daily activities,
  capstone); rejects published in-place edit / archived; new version for
  changes.
- `buildCompleteRoadmapHierarchy()` — deterministic full-duration hierarchy
  (`GENERATED_TEMPLATE_WEEKS=12`, daily ×weeks×7, weekly, monthly, capstone +
  milestones); `roadmapHierarchySchema`-validated for all 13 pathways. NOT
  claimed as reviewed/published curriculum.
- `confirmPathway` redirects to **`/today`**.
- `getLearnerFullSchedule()` + `/learn` **complete roadmap** view (every day
  incl. completed; date, type, effort, status, project); `/today` already
  scheduled normalized activities; project context shown.
- `/today` **journal** + scheduled reviews + pending reviews + notifications +
  next action.

**Verified offline:** typecheck; **17 test files / 105 tests**; production
build; NOT live-verified on Supabase. **Faithful scope check against your
foundation:** (1) assessment→ranked pathway ✓; (2) register + choose pathway ✓
(+ auto roadmap); (3) `/today` learning task + project context + journal +
reviews + notifications + next action + full roadmap access; **"project for the
day" = weekly project + activity deliverables, not a separate per-day project**;
complete duration roadmap = `learner_activities` scheduled `dayNumber` across
full duration + rendered.

## Milestone 9 — verification sweep (offline; live checks outstanding)

**Run:** `npm run typecheck` (clean) · `npm test` (**17 files / 105 tests**)
· `npm run build` (`exit=0`).

**Admin publish:** `/admin/roadmaps` “Publish draft templates” →
`publishRoadmapTemplate`; create form no longer offers `published` for
incomplete templates; `publishRoadmapTemplate` verifies completeness even when
already published.

**Checklist status (honest):**

| Item | Status |
|---|---|
| Assessment regression | Pass (`scoring.test.ts`); live not re-run |
| Roadmap template authoring + assignment | Code + tests; generated-template schema tested for all 13 pathways; **no live published template verified** |
| Daily / weekly / monthly scheduling | `schedule` + `period` + `today` tests; live `scheduled_date` not verified; **calendar-aware capacity/dependency scheduling partial** |
| Project + capstone progression | Code; `review.test.ts`, project review RPC applied (owner); live not re-run |
| Execution history | `execution.test.ts`; live not verified |
| Review calculations | `synthesize`, `period` tests; live not verified |
| AI fallback | `service` + `provider` tests incl. noop/throw/invalid + chain; **live provider already smoke-tested (Gemini→Groq); fallback re-tested offline** |
| Notification idempotency | `schedule` keys + DB unique `idempotency_key`; scratch-PG verified earlier; live `emailed>0` not observed |
| Notification preferences / quiet hours / timezone | `time` + `schedule` tests; live not verified |
| Email retry | `retryFailedEmails` backoff + `retrying`; test `Resend` send verified; **retry against Resend not observed** |
| Learner / mentor / admin authorization | Source checks + `authz.test`; **not verified Learner A/B live**; `assignMentor` hardened |
| RLS | Migration policies in source; scratch-PG partial; **live RLS not verified** |
| Mobile + desktop | Build; not browser-tested |
| Migration verification | Source inspection + scratch-PG for 0007/0012/0013/0014; **0015 applied by owner**; ordered additive; no destructive migration |
| Production build | `exit=0` |
| Authenticated production smoke | **Not run** (no test account + secrets in sandbox) |

**Files modified:** src/app/{learn,today,collaboration,notifications}/**, 
src/app/admin/(protected)/roadmaps/page.tsx, src/app/api/{ai,cron,notifications}/**,
src/lib/{ai,notifications,reviews,roadmaps,projects,supabase}/**, progress.md,
vercel.json, .env.example, supabase/migrations/0012-0015 (+ none new here).
**Migrations applied by owner:** 0012, 0013, 0014, 0015 (per user; not
re-verified live here). **No new migration in Milestone-9 sweep.**

## Live authenticated journey test (dummy account, 2026-12-08)

**Foundation verified end-to-end on production Supabase + Vercel** with a
temporary confirmed dummy learner (email-confirmation requirement temporarily
disabled by owner, **must re-enable**; test account + generated `FE` roadmap
left for owner cleanup; **nothing sensitive captured**):

1. `POST /api/submissions` `201` + token; `/results/[token]` `200` ranked
   results; leader **Frontend Engineering**.
2. `confirmPathway` (server action) `303 -> /today`.
3. **Roadmap provisioned:** `learner_roadmaps` `pathway_id=FE`, `template_id`
   set, `Template v1`, `start_date 2026-12-08`, `target_end_date 2027-03-02`
   (12 weeks); `template_id` = **system-generated complete template** (no
   published FE template found); **84 scheduled daily activities** rendered;
   legacy `roadmap` snapshot + normalized activities + projects + capstone
   created. `/learn` full roadmap + `/today` scheduled work render.
4. **Today's learning task** `Learn: Semantic HTML and accessible markup`
   (FE first learning goal); `activity_type=learn`; estimated time; purpose;
   `Due today=1`. **Project context:** `Weekly project 1`, `Monthly outcome`,
   `Capstone`. **Journal** + **scheduled reviews** + **notifications** +
   **pending reviews** + **recommended next actions** + **next recommended
   action** + **progress** (honest `completionFraction`, not competence).
5. **Logout** added + verified rendered in header.
6. typecheck + **105 tests** + build + redeploy (`exit=0`).

**Remaining honest gaps unchanged.** **Cleanup:** delete temporary
`pathfinder.dummy*` auth users + generated `FE` learner roadmap; **re-enable
Supabase "Confirm email".** Milestone-9 live checks now partially verified;
live RLS / mentor / admin / email-scheduler still open.

## Remaining recommendations implemented (except Resend paid domain + Cron upgrade)

**Removed / changed:** `/learn` no longer renders legacy 2-milestone
`dailyActivities` + legacy progress when `fullSchedule` (normalized) exists;
legacy retained read-only fallback + backward-compatible `roadmap` JSON; single
normalized + full roadmap view.

**Real calendar scheduling + per-learner availability + timezone:**
- Migration `0016_learner_scheduling_preferences.sql` — `learner_preferences`
  (timezone, `available_minutes_per_day`, `available_days`, preferred + reminder
  fields); RLS owned; **pending owner application**; safe fallbacks when absent.
- `scheduleActivitiesWithCapacity()` pure packing onto available weekdays up to
  daily minutes; oversized sessions scheduled (not split/dropped); order kept.
- `createLearnerRoadmap` schedules template daily activities across available
  days (not consecutive calendar days) honoring `available_days` +
  `available_minutes_per_day`; `getSchedulingPreferences()` reads prefs +
  `notification_preferences.timezone`. Falls back consecutive days on error.
- `/today` + journal use **learner timezone local date** (`zonedParts`).
- **Not** implemented: splitting into sub-day sessions, preferred work-hour
  scheduling, full recalculation on plan changes, weekly boundary preservation.

**Published curriculum per pathway:** `seedGeneratedPublishedTemplatesForAllPathways`
(admin) creates + publishes a complete generated template for every pathway
without a published version; `/admin/roadmaps` button; `ensureLearnerRoadmap`
then prefers it. **Generated scaffolding, NOT verified curriculum**; resource
references not invented. **No per-pathway human-reviewed content added.**

**Notification coverage:** `daily_plan_available`, `project_milestone_due`
(tomorrow/due; capstone + weekly + monthly; disabled category honored);
`project_assignment_received` (create + add member); `project_update_received`
(status + feedback); `mentor_feedback_received`, `evidence_needs_improvement`,
`improvement_action_assigned`; `project_milestone_due`. Cron `/api/cron/notifications`
scans milestones + projects. Not added: push, private previews. **Cron upgrade
excluded;** `daily_plan_available` + reminder share preference toggle.

**AI-assisted review persistence:** `createScheduledReview(aiAssistedReview?)`
adds validated `narrativeSummary` + `improvementSuggestions` + `aiNarrativeSource`
+ corrective suggestions; factual counts stay deterministic; `ai_assisted=true`
only when provider output validated (not fallback); no verification; `/today`
checkbox. Suggestions not auto-apply; `updateReviewRecommendation converted`
remains acceptance path; `/today` pending reviews.

**Peer review / membership:** `addTeamProjectMember`, `removeTeamProjectMember`
(member/creator/admin or self-leave), `listTeamProjectMembers`,
`updateTeamProjectStatus`; membership enforced; `/collaboration` member
add/remove + status + peer/feedback; `project_assignment_received`. Peer
review cannot target self; no rating analytics.

**Reporting pagination:** `fetchAllRows` paged `range` scans; `head` counts;
applied to notifications, projects, reviews. `getAdminSnapshot` already paged.

**Roadmap adjustment workflow:** existing `review_recommendations` →
`updateReviewRecommendation('converted', scheduledDate)`; no automatic
full-roadmap re-plan.

**Checks:** typecheck + **113 tests** + production build. **Not verified live**
(migration `0016` not applied by me; no DB secrets); **Resend paid domain**
excluded; **Cron frequency** excluded.
