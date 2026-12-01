# implementation_plan.md

# PATHFINDER 2.0
## Career Roadmapping & Execution

## 1. Engineering Objective

Extend the existing Pathfinder application into a career discovery, personalized roadmapping, execution tracking and accountability platform.

This is not an LMS implementation.

Pathfinder manages the career development journey and coordinates the activities required to achieve career objectives.

Ruach LMS remains responsible for structured learning delivery, AI tutoring, practice environments and learning content.

### Existing Technology Stack

Retain the existing:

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

Do not introduce a separate backend or microservices.

## 2. Critical Engineering Rules

1. Inspect the actual repository before implementation.
2. Preserve existing assessment functionality.
3. Protect historical assessment results.
4. Do not rebuild the application.
5. Do not introduce destructive database migrations.
6. Use ordered database migrations.
7. Enforce authorization at the server and database levels.
8. Keep service-role credentials server-side.
9. Validate all inputs with appropriate server-side schemas.
10. Add tests alongside implementation.
11. Use reusable pathway templates and individualized roadmaps.
12. Preserve historical execution and review records.
13. Avoid unnecessary infrastructure and paid services.
14. Do not implement LMS functionality.
15. Do not claim successful verification without executing the relevant checks.

## 3. Proposed Application Architecture

Retain the existing modular monolith.

Suggested organization, adapted to the actual repository:

```text
src/
  app/
    assessment/
    results/
    auth/

    dashboard/
      page.tsx

    roadmap/
      page.tsx
      [roadmapId]/

    execution/
      daily/
      weekly/
      monthly/

    reviews/
      daily/
      weekly/
      monthly/

    projects/
    collaboration/
    mentorship/
    portfolio/

    mentor/
      dashboard/
      learners/
      reviews/

    admin/
      cohorts/
      learners/
      pathways/
      roadmaps/
      reviews/
      reports/

    api/

  components/
    assessment/
    dashboard/
    roadmap/
    execution/
    reviews/
    mentorship/
    collaboration/
    projects/
    portfolio/
    admin/
    shared/

  lib/
    assessment/
    auth/
    pathways/
    roadmaps/
    execution/
    progress/
    reviews/
    mentorship/
    collaboration/
    projects/
    portfolio/
    supabase/
    validation/

supabase/
  migrations/
```

Do not reorganize existing working files solely to match this proposed structure.

## 4. Proposed Database Design

Inspect existing tables and reuse appropriate structures where possible.

Avoid duplicate entities.

### 4.1 User Profiles

`profiles`

Suggested fields:

- id — references Supabase Auth user.
- display_name.
- avatar_url.
- bio.
- created_at.
- updated_at.

### 4.2 Cohorts

`cohorts`

Suggested fields:

- id.
- name.
- description.
- start_date.
- end_date.
- status.
- created_by.
- created_at.
- updated_at.

Cohorts should support different programme durations in the future.

### 4.3 Memberships

`cohort_memberships`

Suggested fields:

- id.
- cohort_id.
- user_id.
- role.
- status.
- joined_at.

Roles:

- learner.
- mentor.
- administrator.

Use a secure administrator authorization mechanism. Do not allow users to grant themselves privileged roles.

### 4.4 Mentor Assignments

`mentor_assignments`

Suggested fields:

- id.
- cohort_id.
- mentor_id.
- learner_id.
- status.
- assigned_at.
- assigned_by.

Support reassignment while preserving assignment history.

### 4.5 Pathway Definitions

`pathways`

Reuse the existing pathway definitions where possible.

Do not create a duplicate pathway catalogue.

Preserve the existing 13 pathways and their identifiers unless a migration is explicitly justified.

### 4.6 Learner Pathway Selection

`learner_pathways`

Suggested fields:

- id.
- learner_id.
- cohort_id.
- pathway_id.
- selection_source.
- selection_reason.
- status.
- assigned_by.
- selected_at.
- updated_at.

Selection sources:

- assessment_recommendation.
- learner_selection.
- administrator_assignment.

Preserve the original assessment recommendation separately from the learner's confirmed pathway.

### 4.7 Roadmap Templates

`roadmap_templates`

Suggested fields:

- id.
- pathway_id.
- title.
- description.
- target_experience_level.
- target_duration_weeks.
- version.
- status.
- created_by.
- created_at.
- updated_at.

Templates must be versioned.

### 4.8 Roadmap Template Milestones

`roadmap_template_milestones`

Suggested fields:

- id.
- template_id.
- title.
- description.
- period_type.
- period_number.
- objectives.
- expected_outcomes.
- completion_criteria.
- estimated_hours.
- sort_order.

Support daily, weekly, monthly and programme-level milestone definitions where appropriate.

### 4.9 Roadmap Template Activities

`roadmap_template_activities`

Suggested fields:

- id.
- milestone_id.
- title.
- description.
- activity_type.
- resource_url.
- estimated_minutes.
- required.
- completion_criteria.
- sort_order.

Activity types:

- learn.
- practise.
- build.
- demonstrate.
- review.

A resource URL may point to external documentation, courses, tutorials or Ruach LMS. Pathfinder should not host a duplicate course-management system.

### 4.10 Individual Roadmaps

`learner_roadmaps`

Suggested fields:

- id.
- learner_id.
- cohort_id.
- pathway_id.
- template_id.
- template_version.
- title.
- career_objective.
- start_date.
- target_end_date.
- status.
- assigned_by.
- created_at.
- updated_at.

An assigned roadmap must preserve its original template version or snapshot so later template changes do not silently alter an active learner's plan.

### 4.11 Individual Milestones

`learner_milestones`

Suggested fields:

- id.
- roadmap_id.
- title.
- description.
- period_type.
- period_number.
- start_date.
- due_date.
- objectives.
- expected_outcomes.
- completion_criteria.
- status.
- created_at.
- updated_at.

### 4.12 Execution Activities

`learner_activities`

Suggested fields:

- id.
- roadmap_id.
- milestone_id.
- title.
- description.
- activity_type.
- resource_url.
- estimated_minutes.
- due_date.
- completion_criteria.
- status.
- completed_at.
- created_at.
- updated_at.

Statuses:

- not_started.
- in_progress.
- submitted.
- completed.
- verified.
- needs_revision.
- rescheduled.

Preserve status history through an activity-history table or an equivalent auditable mechanism.

### 4.13 Daily Execution Records

`daily_execution_logs`

Suggested fields:

- id.
- learner_id.
- activity_id.
- execution_date.
- time_spent_minutes.
- work_summary.
- blockers.
- evidence_reference.
- created_at.
- updated_at.

Allow multiple execution records where appropriate without double-counting progress.

### 4.14 Learning and Work Journal

`journal_entries`

Suggested fields:

- id.
- learner_id.
- cohort_id.
- entry_date.
- what_i_learned.
- what_i_practised.
- what_i_built.
- challenges.
- resolution.
- next_steps.
- visibility.
- created_at.
- updated_at.

Private should be the default visibility.

Allow explicit sharing with mentors where appropriate.

### 4.15 Evidence Records

`activity_evidence`

Suggested fields:

- id.
- activity_id.
- learner_id.
- evidence_type.
- title.
- description.
- external_url.
- storage_path.
- submitted_at.
- reviewed_at.
- reviewed_by.
- review_status.

Support:

- GitHub repositories.
- Deployed applications.
- Documents.
- Screenshots.
- Other approved project evidence.

Use private storage buckets and appropriate storage policies when uploads are supported.

### 4.16 Reviews

`reviews`

Suggested fields:

- id.
- learner_id.
- cohort_id.
- reviewer_id.
- review_type.
- period_start.
- period_end.
- completion_data.
- competency_feedback.
- strengths.
- weaknesses.
- blockers.
- action_items.
- overall_feedback.
- status.
- created_at.
- updated_at.

Review types:

- daily_self_review.
- weekly_self_review.
- weekly_mentor_review.
- monthly_review.
- midpoint_review.
- final_review.
- peer_review.

Use structured competency criteria and qualitative feedback rather than relying on a single arbitrary performance score.

### 4.17 Improvement Actions

`improvement_actions`

Suggested fields:

- id.
- learner_id.
- review_id.
- assigned_by.
- title.
- description.
- due_date.
- status.
- completed_at.
- created_at.
- updated_at.

These actions should connect review findings to future execution activities.

### 4.18 Peer Collaboration

`discussions`

Suggested fields:

- id.
- cohort_id.
- pathway_id.
- author_id.
- title.
- body.
- visibility.
- created_at.
- updated_at.

`discussion_comments`

Suggested fields:

- id.
- discussion_id.
- author_id.
- body.
- parent_comment_id.
- created_at.
- updated_at.

### 4.19 Team Projects

`team_projects`

Suggested fields:

- id.
- cohort_id.
- title.
- description.
- objectives.
- status.
- created_by.
- created_at.
- updated_at.

`team_project_members`

Suggested fields:

- id.
- project_id.
- user_id.
- responsibility.
- joined_at.

`team_project_milestones`

Suggested fields:

- id.
- project_id.
- title.
- description.
- due_date.
- status.
- created_at.
- updated_at.

### 4.20 Competency Records

`competency_records`

Suggested fields:

- id.
- learner_id.
- pathway_id.
- competency_name.
- description.
- evidence_id.
- review_id.
- assessment_status.
- verified_by.
- verified_at.
- created_at.

Distinguish self-reported competencies from verified competencies.

### 4.21 Audit History

`audit_logs`

Suggested fields:

- id.
- actor_id.
- action.
- entity_type.
- entity_id.
- metadata.
- created_at.

Log important changes to roles, membership, pathways, roadmaps, reviews and administrative assignments.

## 5. Roadmap Engine

### 5.1 Template Structure

Create reusable roadmap templates for each pathway.

Each template should define:

- Target experience level.
- Career objective.
- Required competencies.
- Technical topics.
- Tools and technologies.
- Daily and weekly activities.
- Monthly or programme milestones.
- Expected projects.
- Evidence requirements.
- Completion criteria.

### 5.2 Personalization

Use the following information:

- Selected pathway.
- Assessment recommendations.
- Existing knowledge.
- Experience level.
- Available hours.
- Career objective.
- Programme duration.
- Identified skill gaps.

Personalization must adjust the workload and progression without compromising essential competency outcomes.

### 5.3 Roadmap Assignment

When assigning a roadmap:

1. Select the learner.
2. Confirm the learner's pathway.
3. Review their baseline experience.
4. Select an appropriate template.
5. Set the programme duration.
6. Generate the individual roadmap from a versioned template.
7. Adjust the roadmap to the learner's circumstances.
8. Publish it to the learner workspace.

The roadmap should be independently editable without changing the original template.

### 5.4 AI-Assisted Roadmap Generation

AI-assisted generation may be introduced later.

If introduced:

- Use approved pathway competency definitions.
- Generate draft activities rather than unrestricted curricula.
- Validate generated structures against defined schemas.
- Require administrative or mentor approval before publishing.
- Preserve the published roadmap version.
- Never make paid AI services a requirement for core platform operation.

## 6. Execution Planner

The planner must connect daily work to larger objectives.

Example:

```text
Career Objective
    |
    +-- Monthly Milestone
          |
          +-- Weekly Objective
                |
                +-- Daily Activity
                      |
                      +-- Evidence
                      |
                      +-- Review
```

Each activity should have:

- A clear objective.
- A defined activity category.
- An expected outcome.
- Estimated effort.
- Completion criteria.
- Relevant resources.
- Evidence requirements where applicable.

### 6.1 Schedule Adaptation

Support:

- Rescheduling incomplete activities.
- Adjusting workload.
- Reprioritizing objectives.
- Adding corrective activities after reviews.
- Accelerating progression when appropriate.

Never delete historical execution records when a roadmap is adjusted.

## 7. Progress and Evidence Engine

Progress must be derived from persisted records.

Track separately:

1. Activity execution.
2. Deliverables submitted.
3. Deliverables reviewed.
4. Competencies demonstrated.
5. Milestones achieved.

Do not present a 100% task completion figure as proof of career readiness.

The dashboard should show both execution progress and demonstrated competency.

## 8. Review Engine

### 8.1 Daily Review

Capture:

- Planned work.
- Completed work.
- Learning and practical achievements.
- Evidence.
- Challenges.
- Lessons learned.
- Next actions.

### 8.2 Weekly Review

Evaluate:

- Weekly objectives.
- Activity completion.
- Work quality.
- Project progress.
- Time management.
- Knowledge gaps.
- Outstanding blockers.

Generate suggested adjustments for the next week.

### 8.3 Monthly Review

Evaluate:

- Progress against career objectives.
- Competency development.
- Practical project achievements.
- Strengths and development areas.
- Consistency.
- Mentor feedback.
- Roadmap adjustments.

### 8.4 Review Integrity

A review must retain:

- Reviewer identity.
- Review period.
- Supporting evidence.
- Feedback.
- Improvement actions.
- Timestamp.

Historical reviews must not be overwritten by subsequent evaluations.

## 9. Mentorship and Collaboration

### Mentorship

Implement:

- Mentor assignment.
- Assigned learner dashboard.
- Progress visibility.
- Evidence review.
- Feedback.
- Improvement actions.
- Review history.

### Collaboration

Prioritize asynchronous collaboration:

- Discussions.
- Comments.
- Resource sharing.
- Peer feedback.
- Accountability partnerships.
- Team projects.
- Responsibilities.
- Shared milestones.

Avoid implementing real-time messaging, voice or video conferencing in the initial release.

Cross-pathway team projects should be supported.

## 10. Dashboard Design

### Learner Dashboard

Show:

- Selected pathway.
- Career objective.
- Overall roadmap.
- Current month and week.
- Today's activities.
- Upcoming deadlines.
- Weekly progress.
- Recent achievements.
- Pending reviews.
- Mentor feedback.
- Current projects.
- Next recommended action.

### Mentor Dashboard

Show:

- Assigned learners.
- Learner progress.
- Outstanding reviews.
- Submitted evidence.
- Overdue activities.
- Blockers requiring attention.
- Project updates.

### Administrator Dashboard

Show:

- Cohort overview.
- Participant count.
- Pathway distribution.
- Roadmap assignment status.
- Daily and weekly participation.
- Monthly progress.
- Learners requiring intervention.
- Mentor assignments.
- Project progress.

Use server-side pagination and efficient database queries.

## 11. Authentication and Authorization

The existing assessment is public and does not require a user account.

Preserve this functionality.

For the new workspace:

- Use Supabase Auth.
- Support email-based authentication.
- Support account recovery.
- Create profiles linked to Auth user IDs.
- Introduce cohort memberships.
- Introduce role-based access.
- Implement explicit RLS policies.

### Existing Participant Claiming

Do not match assessment records using names alone.

Support:

- Secure assessment result token claiming.
- Administrator-issued invitations.
- Manual enrollment when necessary.

Validate claim tokens server-side against stored hashes.

Prevent repeated claims and unauthorized linking.

### Authorization Rules

- Learners can modify their own execution records.
- Learners can access their own private journals.
- Learners can view their assigned roadmaps.
- Mentors can access assigned learners.
- Administrators can manage authorized cohorts.
- No user can modify their own role.
- Public users cannot read private learner data.
- Private evidence is only accessible to authorized users.

## 12. Assessment Preservation

The original assessment must remain operational.

Before modifying scoring:

1. Preserve the original scoring configuration.
2. Evaluate scoring opportunities across all 13 pathways.
3. Review tie handling.
4. Design and test a calibrated model.
5. Introduce new scoring as a new assessment version.
6. Preserve historical submissions and recommendations.

Do not recalculate historical results using new scoring rules.

The learner's confirmed pathway must remain separate from the assessment's recommended pathway.

## 13. Security and Reliability

Implement:

- Server-side Zod validation.
- RLS for private records.
- Secure authentication.
- Role validation.
- Rate limiting.
- Request-size limits.
- Private evidence storage.
- Safe external URL handling.
- CSV formula-injection prevention.
- Audit logs.
- Database indexes.
- Transactional enrollment and pathway assignment.
- Appropriate error handling.

## 14. Testing Strategy

### Unit Tests

- Roadmap template processing.
- Roadmap personalization.
- Activity scheduling.
- Progress calculation.
- Review validation.
- Competency status.
- Activity status transitions.

### Integration Tests

- User onboarding.
- Cohort enrollment.
- Assessment result claiming.
- Pathway confirmation.
- Roadmap assignment.
- Activity tracking.
- Evidence submission.
- Daily and weekly reviews.
- Mentor feedback.
- Collaboration and team projects.

### Security Tests

- Learner A cannot access Learner B's private records.
- Learners cannot change their roles.
- Mentors cannot access unauthorized learners.
- Private evidence cannot be accessed publicly.
- Assessment tokens cannot be claimed repeatedly.
- Unauthorized users cannot modify roadmaps.
- Cohort content respects membership and visibility.

### Release Verification

Run:

```bash
npm run typecheck
npm test
npm run build
```

Verify database migrations and RLS against the configured Supabase project.

Perform browser tests on mobile and desktop.

Report actual results.

## 15. Immediate Implementation Strategy

Because the workation has started, prioritize a usable MVP.

### Phase A — Participant Access

- Cohort setup.
- Learner accounts.
- Participant enrollment.
- Pathway confirmation.

### Phase B — Career Roadmaps

- Pathway roadmap templates.
- Individual roadmap assignment.
- Daily activities.
- Weekly objectives.
- Monthly milestones.

### Phase C — Execution

- Learner dashboard.
- Daily progress records.
- Activity tracking.
- Learning journal.
- Evidence submission.

### Phase D — Accountability

- Daily reflection.
- Weekly reviews.
- Mentor feedback.
- Roadmap adjustments.

### Phase E — Collaboration

- Discussions.
- Peer feedback.
- Accountability partnerships.
- Team projects.

### Phase F — Reporting

- Competency records.
- Progress reports.
- Portfolio.
- Administrator insights.

## 16. OpenCode Execution Protocol

OpenCode must implement incrementally.

For every phase:

1. Inspect relevant existing files.
2. Explain the proposed changes.
3. Identify affected routes and components.
4. Identify database migrations.
5. Identify authorization implications.
6. Implement the smallest coherent feature.
7. Add tests.
8. Run verification.
9. Report results and limitations.
10. Wait for approval before proceeding to the next major phase.

### First Assignment

Execute Milestone 0.

Then propose and implement the smallest safe Phase A foundation.

Do not attempt the entire release in one operation.

**The immediate engineering objective is to give every workation participant a clear career direction, a practical roadmap and a functional system for tracking daily execution.**

Pathfinder must remain focused on career development and accountability, while Ruach remains responsible for structured learning and technical skill delivery.
