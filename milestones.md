# milestones.md

# PATHFINDER 2.1
## Daily Driver & Review Engine

## Delivery Strategy

This release prioritizes the actual daily user experience.

The current codebase already contains useful foundations for authentication, roadmaps, execution logs, journals, reviews, mentorship, collaboration and portfolios.

The goal is to make these features work as one connected system, not to rebuild them.

---

## Milestone 0 — Current-State Reconciliation and Security

**Priority:** Critical

### Objectives

- Reconcile the existing source code against `progress.md`.
- Remove outdated and contradictory implementation claims.
- Verify all five existing ordered migrations.
- Identify implemented, incomplete and unverified features.
- Review every server action that uses the Supabase administrative client.
- Verify learner ownership, mentor permissions and administrator permissions.
- Preserve existing production records.

### Deliverables

- Accurate architecture and feature inventory.
- Updated `progress.md`.
- Security findings and remediation list.
- Database migration verification report.
- Existing test baseline.
- Prioritized implementation tasks.

### Acceptance Criteria

- No contradictory status statements remain.
- Learner operations derive identity from the authenticated session.
- Form-supplied learner IDs are never treated as authorization.
- Mentor operations verify active assignments.
- Existing assessment and roadmap records remain intact.
- No destructive migration is introduced.

---

## Milestone 1 — Roadmap Structure and Project Intelligence

<badge color="success">Highest product priority</badge>

### Objectives

Turn existing roadmap generation into a meaningful career execution plan.

### Features

- Versioned roadmap templates.
- Actual template milestone and activity authoring.
- Pathway-specific competency mapping.
- Daily activity definitions.
- Weekly objectives.
- Weekly mini-projects and deliverables.
- Monthly projects and milestones.
- Capstone project definitions.
- Dependencies and progression rules.
- Expected effort.
- Acceptance criteria.
- Evidence requirements.
- Individual roadmap snapshots.

### Acceptance Criteria

- Roadmap assignment uses the actual published template contents.
- Templates are not merely metadata records.
- Every roadmap has daily, weekly and monthly structure.
- Every roadmap has an explicit capstone.
- Weekly deliverables connect to monthly outcomes.
- Monthly outcomes contribute to the capstone where appropriate.
- Individual changes do not modify the source template.
- Existing roadmap snapshots remain readable.

---

## Milestone 2 — Real Daily Scheduling and Daily Driver

### Objectives

Turn the roadmap into a dated and actionable daily execution plan.

### Features

- Calendar-aware daily scheduling.
- Daily activity priorities.
- Estimated effort.
- Activity dependencies.
- Due dates.
- Rescheduling.
- Today's priorities.
- Overdue activities.
- Upcoming activities.
- Next recommended action.
- Project context for each activity.
- Execution time tracking.
- Blocker reporting.
- Daily work summary.
- Evidence submission.

### Acceptance Criteria

- Activities have actual dates.
- Activities fit the user's declared available time.
- Activities connect to weekly objectives and projects.
- Rescheduling does not erase history.
- The Today dashboard shows the correct work for the user's local date.
- Users can quickly record work without navigating multiple unrelated forms.
- The dashboard identifies overdue and blocked activities.

---

## Milestone 3 — Project Progression and Capstone Tracking

### Objectives

Connect daily execution to meaningful project outcomes.

### Features

- Individual projects.
- Weekly mini-projects.
- Monthly integrated projects.
- Capstone projects.
- Project milestones.
- Project deliverables.
- Project evidence.
- Project acceptance criteria.
- Project progress summaries.
- Team project relationships.
- Individual responsibilities.
- Project review records.

### Acceptance Criteria

- Daily activities contribute to a defined project or competency objective.
- Weekly project deliverables can be reviewed.
- Monthly projects have clear acceptance criteria.
- Capstone milestones are visible throughout the programme.
- Individual and team projects are distinguishable.
- Project progress is based on milestone and deliverable records.

---

## Milestone 4 — Daily, Weekly and Monthly Review Engine

### Objectives

Make Pathfinder evaluate work and recommend what should happen next.

### Features

**Daily review**
- Planned versus completed activities.
- Work summaries.
- Evidence.
- Blockers.
- Reflection.
- Next-day recommendations.

**Weekly review**
- Weekly objective completion.
- Project deliverables.
- Evidence quality.
- Technical understanding.
- Improvement areas.
- Next-week adjustments.

**Monthly review**
- Competency progression.
- Monthly project evaluation.
- Career objective alignment.
- Mentor feedback.
- Next-month roadmap adjustments.

**Review outputs**
- Achievements.
- Missed objectives.
- Evidence gaps.
- Improvement actions.
- Recommended activities.

### Acceptance Criteria

- Reviews are generated from actual execution records.
- Review periods are explicit.
- Users cannot mark unsubmitted work as verified.
- AI feedback, if enabled, is clearly distinguished from human evaluation.
- Reviews preserve their history.
- Review recommendations can become actionable roadmap activities.

---

## Milestone 5 — AI-Assisted Daily Driver and Reviewer

### Objectives

Introduce contextual assistance without creating another tutoring platform.

### Features

- Daily task explanation.
- Activity breakdown.
- Blocker reflection.
- Daily summary.
- Weekly performance synthesis.
- Evidence-based feedback assistance.
- Skill-gap identification.
- Suggested corrective actions.
- Roadmap adjustment suggestions.

### Acceptance Criteria

- AI uses the learner's actual roadmap and execution context.
- AI does not invent progress or evidence.
- AI does not claim to have inspected inaccessible external work.
- AI feedback references defined acceptance criteria.
- Users can understand why recommendations are made.
- Manual review remains available when AI is unavailable.
- Formal mentor evaluation remains separate.

---

## Milestone 6 — Notification and Reminder System

### Objectives

Keep users informed and accountable without requiring them to constantly check Pathfinder.

### Features

- In-app notification centre.
- Daily plan reminders.
- Activity deadline reminders.
- Overdue activity reminders.
- End-of-day review reminders.
- Weekly review reminders.
- Monthly review reminders.
- Mentor feedback notifications.
- Improvement action notifications.
- Project milestone reminders.
- Notification preferences.
- Timezone support.
- Quiet hours.
- Notification delivery logs.
- Duplicate prevention.
- Retry handling.

### Acceptance Criteria

- Notifications are created from actual user events and schedules.
- In-app notifications are persisted.
- Users can mark notifications read.
- Reminder schedules respect user timezone and preferences.
- Repeated scheduler runs do not create duplicate notifications.
- Failed email deliveries can be retried safely.
- Notifications do not expose private learner information.
- Notification processing is protected from unauthorized invocation.

---

## Milestone 7 — Mentor and Peer Review Improvements

### Objectives

Strengthen human accountability and collaboration.

### Features

- Mentor review queue.
- Assigned learner progress.
- Evidence review.
- Project review.
- Capstone review.
- Structured feedback.
- Improvement actions.
- Peer review.
- Team project feedback.
- Review notifications.

### Acceptance Criteria

- Mentors see actual activity and project progress.
- Mentors can only review authorized learners.
- Peer review respects project membership.
- Feedback is associated with the relevant activity or project.
- Review history is preserved.
- Learners receive notifications when feedback is available.

---

## Milestone 8 — Integrated Dashboard and Reporting

### Objectives

Make the platform's current state immediately understandable.

### Learner Dashboard

- Today's priorities.
- Weekly objectives.
- Monthly outcomes.
- Active projects.
- Capstone progress.
- Upcoming deadlines.
- Outstanding reviews.
- Notifications.
- Recent feedback.
- Next recommended action.

### Mentor Dashboard

- Assigned learners.
- Learners falling behind.
- Pending reviews.
- Evidence awaiting review.
- Project milestones.
- Capstone progress.
- Improvement actions.

### Administrator Dashboard

- Cohort activity.
- Pathway distribution.
- Roadmap assignment.
- Daily and weekly engagement.
- Project progress.
- Review completion.
- Notification delivery health.
- Learners requiring intervention.

### Acceptance Criteria

- Dashboard metrics use persisted records.
- No arbitrary progress percentages.
- Users see only authorized information.
- Queries are paginated and efficient.

---

## Milestone 9 — Quality Assurance and Production Release

### Required Verification

- Assessment regression.
- Roadmap template authoring and assignment.
- Daily scheduling.
- Weekly and monthly scheduling.
- Project progression.
- Capstone tracking.
- Execution history.
- Review calculations.
- AI fallback behavior.
- Notification idempotency.
- Notification preferences.
- Email retry behavior.
- Learner authorization.
- Mentor authorization.
- Administrator authorization.
- RLS.
- Mobile and desktop usability.
- Migration verification.
- TypeScript checks.
- Unit and integration tests.
- Production build.
- Authenticated production smoke tests.

### Acceptance Criteria

The release is complete only when the daily driver, roadmap, projects, reviews and notifications operate together in a verified user journey.

---

## Recommended Execution Order

| Order | Milestone | Priority |
|---|---|---|
| 1 | State reconciliation and security | Critical |
| 2 | Roadmap structure and project intelligence | Critical |
| 3 | Daily scheduling and daily driver | Critical |
| 4 | Project and capstone tracking | Critical |
| 5 | Review engine | Critical |
| 6 | Notifications | Critical |
| 7 | AI-assisted review | High |
| 8 | Mentor and peer review | High |
| 9 | Dashboard and reporting | High |
| 10 | Release verification | Critical |

## Delivery Rule

Implement one coherent milestone at a time.

Do not report a milestone as complete because code has been generated.

Every milestone must include:

- Files modified.
- Database migrations.
- Tests added.
- Tests executed.
- Verification results.
- Known limitations.
- Security implications.
- Remaining tasks.

The immediate MVP is Milestones 0–6. Advanced AI-assisted review and expanded collaboration can be completed incrementally, but the roadmap, daily execution, basic reviews and notifications must work together.
