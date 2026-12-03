# implementation_plan.md

# PATHFINDER 2.1
## Daily Driver & Review Engine

## 1. Engineering Objective

Transform the current Pathfinder implementation into an integrated career execution system.

The platform must connect:

```text
Career Assessment
       |
Confirmed Career Pathway
       |
Career Competencies
       |
Personalized Roadmap
       |
Monthly Outcomes and Projects
       |
Weekly Objectives and Deliverables
       |
Dated Daily Activities
       |
Execution and Evidence
       |
Daily / Weekly / Monthly Reviews
       |
Recommendations and Adjustments
       |
Notifications and Accountability
       |
Demonstrated Competence and Capstone
```

Pathfinder is responsible for guiding, tracking and reviewing this journey.

It is not responsible for hosting courses or replacing Ruach LMS.

## 2. Existing Stack and Architecture

Retain:

- Next.js 15 App Router.
- React 19.
- TypeScript.
- Supabase PostgreSQL.
- Supabase Auth.
- Supabase SSR.
- Tailwind CSS.
- shadcn/ui.
- Zod.
- Vitest.
- Vercel deployment.

Keep the existing modular monolith.

Do not introduce microservices, a separate backend, unnecessary queues or additional infrastructure without a demonstrated need.

## 3. Mandatory Repository Reconciliation

Before implementing new features, inspect:

- `src/lib/roadmaps/generate.ts`
- `src/lib/roadmaps/schedule.ts`
- `src/lib/roadmaps/execution.ts`
- `src/lib/progress/calculate.ts`
- `src/lib/supabase/admin.ts`
- `src/app/learn/page.tsx`
- `src/app/mentor/dashboard/page.tsx`
- `src/app/admin/(protected)/roadmaps/page.tsx`
- `src/app/collaboration/page.tsx`
- `supabase/schema.sql`
- `supabase/migrations/0001` through `0005`
- `progress.md`

### Specific existing implementation defects to address

1. `generateCareerRoadmap()` currently creates a knowledge foundation and a capstone. It does not create the required full daily, weekly and monthly roadmap.
2. `generateWeeklyObjectives()` currently maps individual activities into sequential weeks. This is not a meaningful weekly planning algorithm.
3. `generateDailyActivities()` currently maps each weekly objective into one daily activity. This is not real date-based daily scheduling.
4. `assignRoadmapTemplate()` currently loads template metadata but calls the generic pathway generator. It does not construct the learner's roadmap from the actual saved template milestones and activities.
5. The current template administration interface creates template metadata but does not provide a complete milestone, activity and project authoring experience.
6. The current learner dashboard is still presented as a learning workspace rather than a daily execution dashboard.
7. Notification functionality is not present in the inspected source.
8. Daily and weekly reviews are currently record-submission workflows rather than a complete planned-versus-actual review engine.
9. Some learner server actions pass form-supplied learner identifiers to server-side administrative database functions without independently resolving ownership from the authenticated session.

Do not work around these problems by creating duplicate roadmap or execution systems.

## 4. Security Remediation

This is a release blocker.

### 4.1 Authentication

Every learner-facing server action must:

1. Retrieve the current authenticated user.
2. Reject unauthenticated requests.
3. Resolve the learner record using the authenticated user's ID.
4. Ignore or independently validate learner identifiers supplied by forms.
5. Verify that the requested roadmap, activity, journal entry, evidence or review belongs to that learner.

### 4.2 Mentor Authorization

Before allowing a mentor to:

- Review evidence.
- Review a project.
- Create improvement actions.
- View learner progress.
- Submit feedback.

Verify an active mentor assignment or administrator authorization.

### 4.3 Administrative Operations

Administrative operations must verify the administrator's identity and allowlist status server-side.

### 4.4 Service-Role Usage

The Supabase service-role client must never be treated as an authorization mechanism.

Every operation using it must perform explicit authorization checks before reading or writing sensitive records.

### 4.5 Required Tests

- Unauthenticated users cannot invoke learner mutations.
- Learner A cannot modify Learner B's activities.
- Learner A cannot submit evidence for Learner B.
- Learner A cannot create reviews for Learner B.
- Mentors cannot access unassigned learners.
- Learners cannot grant themselves mentor or administrator permissions.

## 5. Roadmap Engine Redesign

### 5.1 Roadmap Hierarchy

Introduce a structured roadmap hierarchy:

```text
Career Objective
    |
    +-- Selected Pathway
          |
          +-- Required Competencies
                |
                +-- Monthly Outcomes
                |     |
                |     +-- Monthly Project
                |           |
                |           +-- Weekly Objectives
                |                 |
                |                 +-- Weekly Project / Deliverable
                |                       |
                |                       +-- Daily Activities
                |                             |
                |                             +-- Evidence
                |                             +-- Review
                |
                +-- Capstone Project
                      |
                      +-- Capstone Milestones
                            |
                            +-- Weekly Contributions
```

The actual relationship should allow weekly projects to exist independently where appropriate, but they should be linked to monthly outcomes and the capstone when relevant.

### 5.2 Roadmap Template Contents

A published template must contain actual roadmap content.

A template should include:

- Pathway.
- Target experience level.
- Programme duration.
- Career objective.
- Competency definitions.
- Monthly milestones.
- Weekly objectives.
- Daily activity definitions.
- Weekly project definitions.
- Monthly project definitions.
- Capstone definition.
- Expected deliverables.
- Completion criteria.
- Estimated time.
- Resource references.
- Dependencies.

A template with only a title, pathway and duration is not a usable roadmap template.

### 5.3 Template Authoring Interface

Extend `/admin/roadmaps`.

Administrators should be able to:

1. Create a draft template.
2. Define its career objective.
3. Add required competencies.
4. Add monthly outcomes.
5. Add weekly objectives.
6. Add daily activities under weekly objectives.
7. Define weekly projects.
8. Define monthly projects.
9. Define the capstone.
10. Add project milestones and deliverables.
11. Add acceptance criteria.
12. Publish a version.

Support editing and previewing before publication.

Do not allow edits to a published version to silently change assigned roadmaps. Require a new version.

### 5.4 Suggested Data Model

Reuse existing tables and introduce only missing structures.

Existing structures to retain:

- `roadmap_templates`
- `roadmap_template_milestones`
- `roadmap_template_activities`
- `learner_roadmaps`
- `learner_activities`
- `learner_activity_history`
- `daily_execution_logs`
- `activity_evidence`
- `team_projects`
- `team_project_members`
- `team_project_milestones`

Potential additions:

#### `roadmap_template_projects`

Suggested fields:

- id
- template_id
- milestone_id
- project_type (`weekly`, `monthly`, `capstone`)
- title
- problem_statement
- description
- objectives
- expected_deliverables
- required_competencies
- acceptance_criteria
- estimated_hours
- sort_order
- created_at
- updated_at

#### `learner_milestones`

Suggested fields:

- id
- roadmap_id
- template_milestone_id
- title
- description
- period_type (`monthly`, `weekly`)
- period_number
- start_date
- due_date
- objectives
- expected_outcomes
- completion_criteria
- status
- created_at
- updated_at

#### `learner_projects`

Suggested fields:

- id
- roadmap_id
- learner_id
- template_project_id
- project_type (`weekly`, `monthly`, `capstone`)
- title
- problem_statement
- description
- objectives
- deliverables
- acceptance_criteria
- status
- start_date
- due_date
- completed_at
- created_at
- updated_at

#### `learner_project_milestones`

Suggested fields:

- id
- project_id
- title
- description
- due_date
- acceptance_criteria
- status
- created_at
- updated_at

Add an optional relationship from `team_projects` to `learner_projects` where collaborative work contributes to a learner's roadmap.

### 5.5 Individual Roadmap Snapshot

When a template is assigned:

1. Load the published template.
2. Load its actual milestones.
3. Load its actual activities.
4. Load its project definitions.
5. Load project milestones and deliverables.
6. Create an immutable snapshot for the learner.
7. Generate individual roadmap records.
8. Generate dated execution activities.
9. Link projects and activities to their parent milestones.
10. Record the template version.

Do not call the generic `generateCareerRoadmap()` as a substitute for reading the assigned template.

Keep the generic generator only for explicitly supported fallback or draft-generation scenarios.

## 6. Real Daily Scheduling Engine

### 6.1 Scheduling Inputs

Use:

- Programme start date.
- Programme end date.
- Learner timezone.
- Available hours per day.
- Available days per week.
- Preferred working hours.
- Activity duration.
- Activity priority.
- Activity dependencies.
- Weekly objectives.
- Monthly milestones.
- Project deadlines.

Add a learner scheduling preference record.

Suggested table: `learner_preferences`

Fields:

- learner_id
- timezone
- available_minutes_per_day
- available_days
- preferred_start_time
- preferred_end_time
- daily_reminder_time
- end_of_day_reminder_time
- weekly_review_day
- weekly_review_time
- monthly_review_day
- monthly_review_time
- quiet_hours_start
- quiet_hours_end
- created_at
- updated_at

### 6.2 Activity Scheduling

Extend `learner_activities` with:

- scheduled_date
- priority
- learner_milestone_id
- project_id
- dependency metadata where appropriate

Keep the existing `due_date` for deadlines.

A scheduled activity is the work intended for a particular day. A due date represents its deadline. Do not confuse the two.

### 6.3 Scheduling Rules

- Respect declared daily availability.
- Respect programme duration.
- Respect task dependencies.
- Distribute work across available days.
- Reserve time for project work and reviews.
- Avoid assigning impossible workloads.
- Keep activities connected to their parent weekly objective.
- Preserve monthly and capstone deadlines.
- Support manual adjustment.
- Record rescheduling history.
- Recalculate future work when plans change without overwriting completed history.

If a task exceeds daily availability, split it into meaningful sessions where possible.

Do not split activities so aggressively that the learner loses sight of the actual objective.

### 6.4 Scheduling Output

For every date, the system should provide:

- Scheduled activities.
- Priority.
- Estimated duration.
- Parent weekly objective.
- Related project.
- Required deliverable.
- Relevant resources.
- Completion criteria.
- Next recommended action.

## 7. Daily Driver Interface

Reframe `/learn` as the main **My Day / Career Execution** workspace.

Suggested navigation:

- Today
- Roadmap
- Projects
- Reviews
- Progress
- Collaboration
- Portfolio

### Today View

Display:

1. Career objective and selected pathway.
2. Current programme week and month.
3. Today's priority.
4. Today's scheduled activities.
5. Time estimates.
6. Project context.
7. Upcoming deadlines.
8. Overdue work.
9. Pending reviews.
10. Notifications.
11. Mentor feedback.
12. Next recommended action.

### Activity Interaction

Each activity should support:

- View details.
- Start.
- Pause or resume.
- Mark as completed by learner.
- Reschedule.
- Record time spent.
- Record work summary.
- Report blockers.
- Submit evidence.
- Request review.

Avoid requiring users to fill multiple unrelated forms for a single activity.

## 8. Project and Capstone Tracking

### 8.1 Project Types

Support:

- Daily micro-builds.
- Weekly mini-projects.
- Monthly integrated projects.
- Capstone projects.
- Collaborative team projects.

Daily micro-builds may be activity deliverables rather than separate project records. Do not create unnecessary project records for every small task.

### 8.2 Project Dashboard

Show:

- Active projects.
- Project type.
- Objectives.
- Current milestones.
- Outstanding deliverables.
- Deadlines.
- Evidence.
- Review status.
- Team responsibilities.
- Capstone progress.

### 8.3 Project Review

Evaluate against explicit acceptance criteria.

A project should not be considered complete solely because a learner marks its status complete.

Track:

- Learner completion.
- Evidence submitted.
- Review requested.
- Reviewer feedback.
- Accepted or requires improvement.
- Final verification.

## 9. Review Engine

### 9.1 Daily Review

Create a daily review using actual records.

Include:

- Scheduled activities.
- Completed activities.
- Incomplete activities.
- Time spent.
- Evidence submitted.
- Blockers.
- Journal reflection.
- Project progress.

Produce:

- Daily achievement summary.
- Unfinished work.
- Issues requiring attention.
- Suggested corrective actions.
- Recommended next-day priorities.

### 9.2 Weekly Review

Include:

- Weekly objectives.
- Daily execution history.
- Project deliverables.
- Evidence.
- Mentor and peer feedback.
- Outstanding blockers.

Produce:

- Weekly performance summary.
- Objectives achieved.
- Objectives missed.
- Quality observations.
- Improvement actions.
- Next-week plan adjustments.

### 9.3 Monthly Review

Include:

- Monthly outcomes.
- Project completion.
- Competencies demonstrated.
- Capstone progress.
- Evidence quality.
- Mentor feedback.

Produce:

- Monthly progress report.
- Competency gaps.
- Project evaluation.
- Next-month priorities.
- Roadmap adjustments.

### 9.4 Review Storage

Reuse the existing `reviews` table where suitable.

Add fields or relationships only when required.

Reviews should reference:

- Learner.
- Roadmap.
- Review period.
- Relevant activities.
- Projects.
- Evidence.
- Reviewer.
- Findings.
- Improvement actions.

Prevent duplicate scheduled reviews for the same learner and period.

### 9.5 Review Modes

**Deterministic review**

Use persisted activity status, evidence, deadlines and acceptance criteria.

**AI-assisted review**

Use an approved provider adapter to synthesize available records and suggest feedback.

**Human review**

Allow mentors to confirm, amend or add formal feedback.

AI must never fabricate project inspection or claim that a repository was reviewed without actual access to its contents.

## 10. AI-Assisted Daily Driver

Build a provider-independent server-side AI interface.

Suggested internal responsibilities:

- Explain today's activities.
- Break an activity into manageable steps.
- Explain acceptance criteria.
- Summarize execution records.
- Identify recurring blockers.
- Draft daily and weekly reviews.
- Suggest corrective activities.
- Recommend schedule adjustments.

### Context

Only provide the minimum necessary authorized context:

- Selected pathway.
- Current roadmap.
- Scheduled activities.
- Relevant project information.
- Execution records.
- Submitted evidence descriptions.
- Previous review outcomes.

### Safety and Reliability

- Validate AI output.
- Keep structured outputs schema-constrained.
- Never allow AI to modify a published roadmap without confirmation.
- Never allow AI to mark work verified.
- Label AI-generated feedback.
- Provide a manual fallback.
- Record meaningful recommendations and user acceptance.

Actual code review of GitHub repositories should require a separately authorized repository-access integration. A URL alone is not evidence that Pathfinder inspected the source code.

## 11. Notification System

### 11.1 Database Design

Introduce:

#### `notifications`

Suggested fields:

- id
- user_id
- learner_id
- notification_type
- title
- body
- action_url
- metadata
- idempotency_key
- read_at
- created_at

#### `notification_preferences`

Suggested fields:

- user_id
- timezone
- in_app_enabled
- email_enabled
- daily_plan_reminder_enabled
- daily_plan_reminder_time
- end_of_day_reminder_enabled
- end_of_day_reminder_time
- weekly_review_reminder_enabled
- weekly_review_day
- weekly_review_time
- monthly_review_reminder_enabled
- monthly_review_day
- monthly_review_time
- deadline_reminders_enabled
- mentor_feedback_enabled
- project_notifications_enabled
- quiet_hours_start
- quiet_hours_end
- created_at
- updated_at

#### `notification_deliveries`

Suggested fields:

- id
- notification_id
- channel
- status
- attempt_count
- provider_message_id
- next_attempt_at
- delivered_at
- last_error
- created_at
- updated_at

Use unique idempotency keys to prevent duplicate notifications.

### 11.2 Event Types

Implement:

- daily_plan_available.
- daily_plan_reminder.
- activity_due_soon.
- activity_overdue.
- end_of_day_review_due.
- weekly_review_due.
- monthly_review_due.
- mentor_feedback_received.
- evidence_needs_improvement.
- improvement_action_assigned.
- project_milestone_due.
- project_assignment_received.
- project_update_received.

### 11.3 Delivery Channels

**In-app notifications**

Required in this release.

Provide:

- Notification badge.
- Notification list.
- Read/unread status.
- Deep links to the relevant activity, review or project.
- Mark as read.
- Mark all as read.

**Email notifications**

Provide a server-side email provider adapter.

Do not bind business logic directly to a single email vendor.

Use environment configuration for provider credentials and sender identity.

Email failures must not prevent in-app notification creation.

**Browser push**

Defer until the in-app and email notification systems are reliable.

### 11.4 Scheduler

Implement a protected scheduled processing endpoint.

Suggested route:

`/api/cron/notifications`

Requirements:

- Validate a server-only cron secret.
- Find due reminder events.
- Respect user timezone.
- Respect quiet hours.
- Respect preferences.
- Generate idempotent notification records.
- Queue email delivery.
- Retry failed email deliveries safely.
- Limit each processing batch.
- Record execution outcomes.

Use the existing hosting platform's supported scheduled execution mechanism after verifying the deployment plan.

Do not introduce a new queue service for the initial implementation.

### 11.5 Notification Behavior

- Do not send duplicate reminders.
- Avoid repeatedly reminding users about the same overdue activity.
- Use configurable reminder windows.
- Prefer grouped summaries when multiple activities are due.
- Do not send notifications for disabled categories.
- Do not expose private evidence or review contents in email previews.
- Provide a clear action link.

## 12. Dashboard and Reporting

### Learner

- Today.
- Current week.
- Current month.
- Active projects.
- Capstone.
- Progress.
- Notifications.
- Pending reviews.
- Mentor feedback.

### Mentor

- Assigned learners.
- Daily and weekly activity.
- Learners requiring attention.
- Evidence awaiting review.
- Project reviews.
- Capstone progress.
- Improvement actions.

### Administrator

- Cohort activity.
- Roadmap assignments.
- Pathway distribution.
- Project progress.
- Review completion.
- Notification delivery health.
- Learners requiring intervention.

Use server-side pagination and database aggregation.

Do not calculate professional competence from task completion percentages alone.

## 13. Migration and Backward Compatibility

Use ordered additive migrations.

Before adding or changing tables:

1. Inspect the actual live schema.
2. Compare it against migrations 0001–0005.
3. Verify which migrations are applied.
4. Identify existing records requiring backfill.
5. Preserve existing JSON roadmap snapshots.
6. Add new relationships without deleting old columns.
7. Create a controlled backfill process.
8. Test migration behavior on a safe environment.
9. Verify RLS after migration.

Do not assume that migration files in the repository have been applied to production.

Do not automatically regenerate or overwrite existing learner roadmaps.

## 14. Testing Strategy

### Roadmap Tests

- Template content is loaded correctly.
- Template version is preserved.
- Daily, weekly and monthly structure is generated correctly.
- Weekly projects connect to monthly outcomes.
- Monthly outcomes connect to capstone where configured.
- Individual adjustments do not alter templates.

### Scheduling Tests

- Date calculations.
- Timezone behavior.
- Available-day constraints.
- Daily workload capacity.
- Dependencies.
- Rescheduling.
- Overdue activities.
- Completed activity preservation.

### Review Tests

- Daily review calculations.
- Weekly review aggregation.
- Monthly review aggregation.
- Evidence-based acceptance criteria.
- Duplicate review prevention.
- AI fallback behavior.

### Notification Tests

- Event creation.
- Idempotency.
- User preferences.
- Timezone handling.
- Quiet hours.
- Duplicate prevention.
- Email retries.
- Unauthorized scheduler invocation.

### Security Tests

- Learner ownership.
- Mentor assignment restrictions.
- Administrator restrictions.
- RLS.
- Private notification access.
- Private evidence access.
- Server action authorization.

### Release Verification

Run:

```bash
npm run typecheck
npm test
npm run build
```

Also run authenticated integration tests and production smoke tests.

Report actual results.

## 15. Implementation Sequence

### Phase 0 — Reconciliation and Security

- Reconcile `progress.md`.
- Verify migrations 0001–0005.
- Fix learner ownership checks.
- Fix mentor authorization gaps.
- Establish integration test baseline.

### Phase 1 — Roadmap and Project Structure

- Improve template authoring.
- Add template projects.
- Implement actual template-driven assignment.
- Create individual milestone and project snapshots.
- Preserve capstone relationships.

### Phase 2 — Daily Scheduling and Daily Driver

- Add learner scheduling preferences.
- Implement date-based scheduling.
- Add workload and dependency handling.
- Improve `/learn` into a Today dashboard.
- Implement activity execution and rescheduling.

### Phase 3 — Project and Capstone Tracking

- Connect activities to projects.
- Implement weekly and monthly projects.
- Implement project deliverables.
- Implement capstone milestones.
- Connect team projects to learner roadmaps.

### Phase 4 — Review Engine

- Daily review.
- Weekly review.
- Monthly review.
- Evidence and acceptance criteria.
- Improvement actions.
- Roadmap adjustment workflow.

### Phase 5 — Notifications

- In-app notification centre.
- Notification preferences.
- Reminder generation.
- Protected scheduler.
- Email delivery.
- Retry and idempotency.

### Phase 6 — AI-Assisted Review

- Provider-independent AI adapter.
- Daily summaries.
- Weekly synthesis.
- Blocker analysis.
- Corrective recommendations.
- Manual fallback.

### Phase 7 — Mentor, Collaboration and Dashboard

- Improve mentor review queue.
- Project and capstone reviews.
- Peer feedback.
- Integrated dashboards.
- Notification delivery reporting.

### Phase 8 — Quality Assurance and Production Release

- Regression tests.
- Security tests.
- Migration verification.
- Authenticated end-to-end tests.
- Mobile and desktop testing.
- Production smoke tests.

## 16. OpenCode Execution Protocol

OpenCode must work incrementally.

For every phase:

1. Inspect the relevant existing implementation.
2. Explain the exact problem being addressed.
3. Identify affected files.
4. Identify database changes.
5. Identify security implications.
6. Implement the smallest coherent feature.
7. Add tests.
8. Run relevant checks.
9. Report actual results.
10. Wait for approval before proceeding to the next major phase.

Do not implement the entire release in one uncontrolled operation.

### First Assignment

Start with Phase 0.

Then implement Phase 1 before building more dashboard features.

The most important correction is to ensure that the actual published roadmap template — including its daily activities, weekly objectives, projects, monthly milestones and capstone — becomes the source of truth for every learner's execution plan.

**Pathfinder must become the system users open to know what to do, the system they return to report what they did, and the system that helps them understand how well they did and what comes next.**
