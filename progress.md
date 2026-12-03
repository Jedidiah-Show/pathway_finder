# PROGRESS - Pathfinder 2.1 Phase 0 Reconciliation

Last reconciled against repository source: December 2, 2026.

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
| `0010_phase3_project_evidence.sql` | project evidence and review records | Present in source | **Not yet confirmed applied** |
| `0011_phase3_atomic_project_reviews.sql` | capstone-milestone evidence, acceptance results and atomic mentor review | Present in source | **Not yet applied/verified; requires 0010 first** |

No migration in this reconciliation is destructive. Existing assessment,
roadmap and execution records are preserved.

## Known Phase 1 blockers

1. `generateCareerRoadmap()` is a two-milestone generic snapshot.
2. `generateWeeklyObjectives()` is sequential, not a project-aware weekly plan.
3. `generateDailyActivities()` is not date-aware.
4. `assignRoadmapTemplate()` does not load actual template milestones/activities
   into a learner roadmap.
5. `/admin/roadmaps` currently creates template metadata, not full hierarchical
   roadmap content.
6. Notification infrastructure is absent.
7. The learner workspace is not yet a Today dashboard.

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

**Implemented in source; live database is migration-gated:**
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
- Team projects remain outside these learner-roadmap evidence/review actions;
  they require a separate membership-aware workflow.

**Not yet verified / remaining risks:**
- Migration `0010` has not been confirmed applied; `0011` depends on it.
- Live evidence/review RLS, mentor/admin authorization and multi-user isolation
  still require verification against the Supabase project.
- Evidence is link-only until a storage upload flow and storage policies exist.
