# milestones.md

# PATHFINDER 2.0
## Career Roadmapping & Execution

## Delivery Strategy

The Engineering Workation begins December 1, 2026.

Development must prioritize the capabilities required to get participants started immediately.

The initial MVP must establish the complete journey from career assessment to pathway selection, personalized roadmap, daily execution and progress review.

Advanced collaboration and portfolio capabilities should follow without delaying the core execution experience.

---

## Milestone 0 — Repository Audit and Existing Application Stabilization

**Priority:** Critical

### Objectives

- Inspect the current repository.
- Understand the existing Next.js and Supabase architecture.
- Inspect the assessment, scoring engine, results and administrator dashboard.
- Review database schema and RLS.
- Identify existing production workflows.
- Preserve current functionality.
- Review existing tests and deployment processes.

### Deliverables

- Architecture report.
- Feature inventory.
- Database relationship diagram.
- Security assessment.
- Migration strategy.
- Existing assessment preservation strategy.
- Updated implementation sequence.

### Acceptance Criteria

- Existing assessment and results remain functional.
- Existing data is protected.
- No destructive migrations are introduced.
- The current application architecture is retained unless a specific problem justifies a change.

---

## Milestone 1 — User Identity, Cohorts and Pathway Confirmation

**Priority:** Critical

### Objectives

Establish individual identities and programme membership.

### Features

- Supabase Auth integration.
- User profiles.
- Learner, mentor and administrator roles.
- Cohort creation and management.
- Participant enrollment.
- Assessment result claiming.
- Pathway recommendation review.
- Pathway confirmation and assignment.
- Pathway change history.

### Acceptance Criteria

- Participants can securely access their workspaces.
- Administrators can manage the workation cohort.
- Existing anonymous assessment submissions remain available.
- Assessment results can be linked to accounts through a secure claim process.
- Learners can confirm their preferred pathways.
- Learners cannot access unauthorized personal information.

---

## Milestone 2 — Personalized Career Roadmap Engine

**Priority:** Critical

### Objectives

Translate selected pathways into actionable development roadmaps.

### Features

- Reusable pathway roadmap templates.
- Experience-level differentiation.
- Career objectives.
- Required competencies.
- Technical topics and tools.
- Learning resources and external references.
- Practical exercises.
- Engineering projects.
- Expected deliverables.
- Success criteria.
- Time estimates.
- Milestone definitions.
- Personalized roadmap assignment.
- Individual roadmap adjustments.

### Acceptance Criteria

- Each learner can receive a pathway-specific roadmap.
- Roadmaps account for individual experience and available time.
- Templates can be reused without forcing identical plans on everyone.
- Individual changes do not modify the source template.
- Each roadmap clearly explains what the learner should accomplish.

---

## Milestone 3 — Daily, Weekly and Monthly Execution Planner

**Priority:** Critical

### Objectives

Convert career roadmaps into manageable execution activities.

### Features

- Daily activities.
- Weekly objectives.
- Monthly milestones.
- Activity categories: Learn, Practise, Build, Demonstrate and Review.
- Estimated time.
- Deadlines.
- Dependencies.
- Completion criteria.
- Deliverables.
- Activity status.
- Schedule adjustments.

### Acceptance Criteria

- Learners know what to work on each day.
- Activities are connected to weekly and monthly objectives.
- Activities contribute to defined career competencies.
- Learners can update their execution status.
- Missed activities can be rescheduled without losing history.
- Progress calculations reflect actual records.

---

## Milestone 4 — Progress Tracking and Evidence

**Priority:** Critical

### Objectives

Create a reliable record of individual execution and achievements.

### Features

- Learner dashboard.
- Daily execution history.
- Weekly progress summaries.
- Monthly progress summaries.
- Learning journal.
- Activity completion records.
- Assignment and project evidence.
- GitHub repository links.
- Deployed application links.
- Blockers and challenges.
- Milestone tracking.

### Acceptance Criteria

- Learners can record daily progress.
- Evidence is associated with relevant activities and projects.
- Historical records remain available.
- Self-reported completion is distinguishable from verified completion.
- Learners can see their progress against the original roadmap.

---

## Milestone 5 — Reviews and Performance Evaluation

**Priority:** High

### Objectives

Establish continuous evaluation and corrective feedback.

### Features

- Daily reflection.
- Weekly review.
- Monthly assessment.
- Midpoint evaluation.
- Final programme review.
- Competency-based evaluation.
- Mentor feedback.
- Corrective actions.
- Roadmap adjustments.
- Review history.

### Acceptance Criteria

- Learners can complete structured reviews.
- Mentors can review authorized individuals.
- Reviews reference actual work and evidence.
- Feedback generates actionable improvement recommendations.
- Roadmaps can be adjusted based on review outcomes.
- Historical evaluations are preserved.

---

## Milestone 6 — Mentorship and Peer Accountability

**Priority:** High

### Objectives

Enable guided professional development.

### Features

- Mentor assignment.
- Mentor dashboard.
- Learner progress overview.
- Scheduled review records.
- Mentor feedback.
- Accountability partnerships.
- Improvement action tracking.
- Mentor observations.

### Acceptance Criteria

- Mentors can access their assigned learners.
- Learners can view and respond to feedback.
- Mentor activities are recorded.
- Accountability actions can be monitored.
- Access is restricted to authorized relationships.

---

## Milestone 7 — Peer Collaboration and Team Projects

**Priority:** High

### Objectives

Support collaborative engineering experiences.

### Features

- Cohort announcements.
- Pathway discussions.
- Technical question threads.
- Resource sharing.
- Peer feedback.
- Team project creation.
- Team membership.
- Responsibility assignments.
- Project milestones.
- Shared evidence and deliverables.
- Mentor project oversight.

### Acceptance Criteria

- Learners can participate in their authorized communities.
- Team members have clearly defined responsibilities.
- Project progress is visible to authorized participants.
- Peer feedback can be recorded.
- Cross-pathway collaboration is supported.

---

## Milestone 8 — Portfolio, Reporting and Administration

**Priority:** High

### Objectives

Give learners a record of their development and administrators visibility into programme outcomes.

### Features

- Competency records.
- Individual project portfolios.
- Team project portfolios.
- Learner progress reports.
- Cohort performance summaries.
- Pathway distribution.
- Mentor activity summaries.
- Learners requiring intervention.
- Search and filtering.
- Pagination.
- CSV exports.
- Administrative audit history.

### Acceptance Criteria

- Learners can present evidence of their development.
- Administrators can monitor cohort execution.
- Reports use persisted data.
- Competency claims are supported by evidence or reviewer evaluation.
- Dashboard performance remains acceptable.

---

## Milestone 9 — Quality Assurance and Release

**Priority:** Critical

### Verification

- Existing assessment regression tests.
- Authentication tests.
- Authorization and RLS tests.
- Pathway assignment tests.
- Roadmap generation and assignment tests.
- Daily and weekly scheduling tests.
- Progress calculation tests.
- Evidence submission tests.
- Review workflow tests.
- Mentor permission tests.
- Collaboration tests.
- Mobile and desktop testing.
- Database migration verification.
- TypeScript verification.
- Production build.
- Deployment smoke tests.

### Acceptance Criteria

- The original assessment remains operational.
- The complete learner execution journey works.
- Daily, weekly and monthly progress is reliable.
- Reviews and feedback work.
- Mentor permissions are correct.
- Collaboration is functional.
- No critical security or data-integrity issues remain.

---

## Recommended Immediate Delivery Sequence

| Priority | Milestone | Reason |
|---|---|---|
| 1 | Repository baseline | Protect existing functionality |
| 2 | User identity and pathway confirmation | Establish learner workspaces |
| 3 | Personalized roadmaps | Give participants direction |
| 4 | Daily/weekly execution | Make the roadmap actionable |
| 5 | Progress and evidence | Track actual work |
| 6 | Reviews | Establish accountability |
| 7 | Mentorship | Support individual development |
| 8 | Collaboration | Enable team development |
| 9 | Portfolio and administration | Demonstrate outcomes |

## Delivery Rule

The immediate MVP is Milestones 1–4, with a minimal daily/weekly self-review capability introduced alongside them.

Do not delay participant onboarding while implementing advanced discussion, team management or portfolio functionality.

Each milestone must include:

- Implementation summary.
- Files modified.
- Database migrations.
- Tests added.
- Verification results.
- Known limitations.
- Outstanding risks.

A milestone is complete only after its acceptance criteria have been verified.
