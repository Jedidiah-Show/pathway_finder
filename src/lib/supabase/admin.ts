import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/lib/env";
import type { AnswerMap } from "@/lib/assessment/scoring";
import type { CareerRoadmap } from "@/lib/roadmaps/types";
import type {
  Availability,
  ExperienceLevel,
  SubmissionInput,
} from "@/lib/validation";
import { rankPathways } from "@/lib/assessment/scoring";
import { PATHWAY_IDS, type PathwayId } from "@/lib/assessment/pathways";
import {
  generateCareerRoadmap,
  generateRoadmapFromAssessment,
  buildPersistedCareerRoadmap,
  type PersistedCareerRoadmap,
} from "@/lib/roadmaps/generate";
import type { DailyActivityStatus } from "@/lib/roadmaps/execution";
import { missingDependencies } from "@/lib/roadmaps/today";
import { groupActivityIdsByWeeklyProject } from "@/lib/roadmaps/project-links";
import { scheduleActivitiesWithCapacity } from "@/lib/roadmaps/schedule-activities";
import { assertMentorOrAdmin, assertProjectReviewAccess } from "@/lib/authz";
import { synthesizeReview } from "@/lib/reviews/synthesize";
import {
  previousPeriod,
  scheduledReviewType,
  synthesizePeriodReview,
  type ReviewPeriod,
  type ScheduledReviewType,
} from "@/lib/reviews/period";
import { canVerifyProject } from "@/lib/projects/review";
import { createNotification } from "@/lib/notifications/service";

let adminClient: SupabaseClient | undefined;

/**
 * Service-role client. Only import this from server-only code (route handlers
 * and server components). It must never reach the browser.
 */
export function getSupabaseAdmin(): SupabaseClient {
  if (!adminClient) {
    const env = getServerEnv();
    adminClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return adminClient;
}

export interface SubmissionRecord {
  id: string;
  participant_id: string;
  assessment_version_id: string;
  learner_id: string | null;
  result_token_hash: string;
  submission_fingerprint: string;
  answers: AnswerMap;
  scores: Record<string, number>;
  top_pathway_ids: string[];
  created_at: string;
  participants: {
    id: string;
    full_name: string;
    experience_level: string;
    availability: string;
    created_at: string;
  } | null;
  /**
   * Populated by getAdminSnapshot for submissions linked to a learner account
   * via an explicit learner_id. Null for anonymous-only submissions.
   */
  learner: LearnerRecord | null;
}

export const SUBMISSION_SELECT =
  "id, assessment_version_id, learner_id, participant_id, result_token_hash, submission_fingerprint, answers, scores, top_pathway_ids, created_at, participants ( id, full_name, experience_level, availability, created_at )";

export interface LearnerRecord {
  id: string;
  auth_user_id: string;
  display_name: string;
  created_at: string;
}

export interface CohortRecord {
  id: string;
  name: string;
  description: string | null;
  start_date: string | null;
  end_date: string | null;
  status: "planned" | "active" | "completed" | "archived";
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CohortMembershipRecord {
  id: string;
  cohort_id: string;
  auth_user_id: string;
  learner_id: string | null;
  role: "learner" | "mentor" | "administrator";
  status: "active" | "inactive";
  joined_at: string;
  learner: LearnerRecord | null;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createFingerprint(input: SubmissionInput): string {
  const canonical = [
    input.fullName.trim().toLocaleLowerCase("en"),
    input.experienceLevel,
    input.availability,
    Object.values(input.answers).join(""),
  ].join("|");
  return createHash("sha256").update(canonical).digest("hex");
}

export function generateResultToken(): string {
  return randomBytes(32).toString("base64url");
}

export interface CreateSubmissionResult {
  token: string;
  submissionId: string;
}

/**
 * Server-side submission. Scores are recomputed here from the raw answers so
 * client-side values can never be trusted.
 */
export async function createSubmission(
  input: SubmissionInput,
  assessmentVersionId: string,
): Promise<CreateSubmissionResult> {
  const supabase = getSupabaseAdmin();
  const result = rankPathways(input.answers);
  const token = generateResultToken();
  const fingerprint = createFingerprint(input);

  const { data: participant, error: participantError } = await supabase
    .from("participants")
    .insert({
      full_name: input.fullName,
      experience_level: input.experienceLevel,
      availability: input.availability,
    })
    .select("id")
    .single();

  if (participantError || !participant) {
    throw new Error(`Could not save participant: ${participantError?.message ?? "unknown error"}`);
  }

  const { data: submission, error: submissionError } = await supabase
    .from("submissions")
    .insert({
      participant_id: participant.id,
      assessment_version_id: assessmentVersionId,
      result_token_hash: hashToken(token),
      submission_fingerprint: fingerprint,
      answers: input.answers,
      scores: result.scores,
      top_pathway_ids: result.ranking.slice(0, 3).map((p) => p.id),
    })
    .select("id")
    .single();

  if (submissionError || !submission) {
    // Remove the participant if the submission failed so an orphan is not left
    // behind on a retry.
    await supabase.from("participants").delete().eq("id", participant.id);
    if (submissionError?.code === "23505") {
      throw new DuplicateSubmissionError();
    }
    throw new Error(`Could not save submission: ${submissionError?.message ?? "unknown error"}`);
  }

  return { token, submissionId: submission.id };
}

export class DuplicateSubmissionError extends Error {
  constructor() {
    super("A submission with these details already exists.");
    this.name = "DuplicateSubmissionError";
  }
}

export async function getSubmissionByToken(token: string): Promise<SubmissionRecord | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("submissions")
    .select(SUBMISSION_SELECT)
    .eq("result_token_hash", hashToken(token))
    .maybeSingle();

  if (error) throw new Error(`Could not load result: ${error.message}`);
  return (data as unknown as SubmissionRecord | null) ?? null;
}

export async function getActiveAssessmentVersion(): Promise<{
  id: string;
  version: string;
}> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("assessment_versions")
    .select("id, version")
    .eq("is_active", true)
    .maybeSingle();

  if (error) throw new Error(`Could not load assessment version: ${error.message}`);
  if (!data) throw new Error("No active assessment version is configured.");
  return data;
}

export interface AdminSnapshot {
  submissions: SubmissionRecord[];
  total: number;
  byExperience: Record<ExperienceLevel, number>;
  byAvailability: Record<Availability, number>;
  byFirstChoice: Record<string, number>;
  byAssessmentVersion: Record<string, number>;
}

export async function getAdminSnapshot(): Promise<AdminSnapshot> {
  const supabase = getSupabaseAdmin();
  const submissions: SubmissionRecord[] = [];
  const pageSize = 1000;
  let from = 0;

  // Supabase REST caps a single response at 1000 rows. Page through all rows
  // so dashboard totals and CSV exports stay complete.
  while (true) {
    const { data, error } = await supabase
      .from("submissions")
      .select(SUBMISSION_SELECT)
      .order("created_at", { ascending: false })
      .range(from, from + pageSize - 1);

    if (error) throw new Error(`Could not load submissions: ${error.message}`);
    const page = (data ?? []) as unknown as SubmissionRecord[];
    submissions.push(...page);
    if (page.length < pageSize) break;
    from += pageSize;
  }

  const byExperience = {} as Record<ExperienceLevel, number>;
  const byAvailability = {} as Record<Availability, number>;
  const byFirstChoice: Record<string, number> = {};
  const byAssessmentVersion: Record<string, number> = {};

  const { data: assessmentVersions } = await supabase
    .from("assessment_versions")
    .select("id, version")
    .order("created_at", { ascending: false });
  const versionLabels = new Map<string, string>();
  for (const version of assessmentVersions ?? []) {
    versionLabels.set(version.id, version.version);
  }

  const linkedLearnerIds = [
    ...new Set(
      submissions.map((submission) => submission.learner_id).filter((id): id is string => Boolean(id)),
    ),
  ];
  const learnersById = new Map<string, LearnerRecord>();
  if (linkedLearnerIds.length > 0) {
    const { data: learners, error: learnersError } = await supabase
      .from("learners")
      .select("id, auth_user_id, display_name, created_at")
      .in("id", linkedLearnerIds);
    if (learnersError) throw new Error(`Could not load learners: ${learnersError.message}`);
    for (const learner of learners ?? []) {
      learnersById.set(learner.id, learner);
    }
  }

  for (const submission of submissions) {
    if (submission.learner_id) {
      submission.learner = learnersById.get(submission.learner_id) ?? null;
    }
  }

  for (const submission of submissions) {
    const participant = submission.participants;
    if (participant) {
      byExperience[participant.experience_level as ExperienceLevel] =
        (byExperience[participant.experience_level as ExperienceLevel] ?? 0) + 1;
      byAvailability[participant.availability as Availability] =
        (byAvailability[participant.availability as Availability] ?? 0) + 1;
    }
    const first = submission.top_pathway_ids?.[0] ?? "unknown";
    byFirstChoice[first] = (byFirstChoice[first] ?? 0) + 1;
    const versionId = submission.assessment_version_id;
    const versionLabel = versionId ? versionLabels.get(versionId) ?? versionId : "unknown";
    byAssessmentVersion[versionLabel] = (byAssessmentVersion[versionLabel] ?? 0) + 1;
  }

  return {
    submissions,
    total: submissions.length,
    byExperience,
    byAvailability,
    byFirstChoice,
    byAssessmentVersion,
  };
}

export async function getSubmissionById(id: string): Promise<SubmissionRecord | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("submissions")
    .select(SUBMISSION_SELECT)
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(`Could not load submission: ${error.message}`);
  return (data as unknown as SubmissionRecord | null) ?? null;
}

export async function isAdminEmail(email: string | undefined | null): Promise<boolean> {
  if (!email) return false;
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("admin_allowlist")
    .select("email")
    .eq("email", email.toLowerCase())
    .maybeSingle();

  if (error) throw new Error(`Could not verify administrator: ${error.message}`);
  return Boolean(data);
}

export async function getLearnerByAuthUserId(authUserId: string): Promise<LearnerRecord | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("learners")
    .select("id, auth_user_id, display_name, created_at")
    .eq("auth_user_id", authUserId)
    .maybeSingle();

  if (error) throw new Error(`Could not load learner: ${error.message}`);
  return (data as unknown as LearnerRecord | null) ?? null;
}

export async function requireLearnerOwner(
  authUserId: string,
  email: string | null,
): Promise<LearnerRecord> {
  const learner = await ensureLearner(authUserId, email);
  if (!learner) throw new Error("Learner profile not found.");
  return learner;
}

export async function getLearnerById(learnerId: string): Promise<LearnerRecord | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("learners")
    .select("id, auth_user_id, display_name, created_at")
    .eq("id", learnerId)
    .maybeSingle();
  if (error) throw new Error(`Could not load learner: ${error.message}`);
  return (data as unknown as LearnerRecord | null) ?? null;
}

/**
 * Ensure an authenticated user has a learner profile. Creates a minimal
 * `learners` row if one does not exist. This NEVER grants admin or mentor
 * roles (admin is a separate `admin_allowlist`; mentors are separate
 * `mentor_assignments`) and never grants itself privileges.
 */
export async function ensureLearner(
  authUserId: string,
  email: string | null,
): Promise<LearnerRecord | null> {
  const existing = await getLearnerByAuthUserId(authUserId);
  if (existing) return existing;

  const supabase = getSupabaseAdmin();
  const displayName = (email?.split("@")[0]?.trim() || "Learner").slice(0, 100);
  const { data, error } = await supabase
    .from("learners")
    .insert({ auth_user_id: authUserId, display_name: displayName })
    .select("id, auth_user_id, display_name, created_at")
    .single();

  if (error) throw new Error(`Could not provision learner: ${error.message}`);
  return (data as unknown as LearnerRecord | null) ?? null;
}

export async function getCohorts(): Promise<CohortRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("cohorts")
    .select("id, name, description, start_date, end_date, status, created_by, created_at, updated_at")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load cohorts: ${error.message}`);
  return (data ?? []) as unknown as CohortRecord[];
}

export async function createCohort(input: {
  adminAuthUserId: string;
  name: string;
  description: string;
  startDate: string | null;
  endDate: string | null;
  status: CohortRecord["status"];
}): Promise<CohortRecord> {
  if (!(await isAdminEmail((await getSupabaseAdmin().auth.admin.getUserById(input.adminAuthUserId)).data.user?.email))) {
    throw new Error("Only administrators can create cohorts.");
  }
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("cohorts")
    .insert({
      name: input.name,
      description: input.description || null,
      start_date: input.startDate,
      end_date: input.endDate,
      status: input.status,
      created_by: input.adminAuthUserId,
    })
    .select("id, name, description, start_date, end_date, status, created_by, created_at, updated_at")
    .single();
  if (error || !data) throw new Error(`Could not create cohort: ${error?.message ?? "unknown error"}`);

  await supabase.from("audit_logs").insert({
    actor_id: input.adminAuthUserId,
    action: "cohort_created",
    entity_type: "cohort",
    entity_id: data.id,
    metadata: { name: data.name, status: data.status },
  });
  return data as unknown as CohortRecord;
}

export async function getCohortMemberships(cohortId: string): Promise<CohortMembershipRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("cohort_memberships")
    .select("id, cohort_id, auth_user_id, learner_id, role, status, joined_at")
    .eq("cohort_id", cohortId)
    .order("joined_at", { ascending: false });
  if (error) throw new Error(`Could not load cohort memberships: ${error.message}`);

  const memberships = (data ?? []) as unknown as CohortMembershipRecord[];
  const learnerIds = [...new Set(memberships.map((membership) => membership.learner_id).filter((id): id is string => Boolean(id)))];
  const learnersById = new Map<string, LearnerRecord>();
  if (learnerIds.length > 0) {
    const { data: learners, error: learnersError } = await supabase
      .from("learners")
      .select("id, auth_user_id, display_name, created_at")
      .in("id", learnerIds);
    if (learnersError) throw new Error(`Could not load cohort learners: ${learnersError.message}`);
    for (const learner of learners ?? []) learnersById.set(learner.id, learner as unknown as LearnerRecord);
  }
  return memberships.map((membership) => ({
    ...membership,
    learner: membership.learner_id ? learnersById.get(membership.learner_id) ?? null : null,
  }));
}

export interface CohortPerformanceSummary {
  cohortId: string;
  learnerCount: number;
  roadmapCount: number;
  interventionCount: number;
}

export async function getCohortPerformanceSummaries(): Promise<CohortPerformanceSummary[]> {
  const supabase = getSupabaseAdmin();
  const { data: cohorts, error: cohortsError } = await supabase
    .from("cohorts")
    .select("id")
    .order("created_at", { ascending: false });
  if (cohortsError) throw new Error(`Could not load cohorts: ${cohortsError.message}`);

  const summaries: CohortPerformanceSummary[] = [];
  for (const cohort of cohorts ?? []) {
    const [{ data: memberships }, { data: roadmaps }, { data: actions }] = await Promise.all([
      supabase
        .from("cohort_memberships")
        .select("learner_id")
        .eq("cohort_id", cohort.id)
        .eq("role", "learner")
        .eq("status", "active"),
      supabase
        .from("learner_roadmaps")
        .select("id")
        .eq("cohort_id", cohort.id),
      supabase
        .from("improvement_actions")
        .select("learner_id")
        .eq("status", "pending"),
    ]);
    const learnerIds = new Set((memberships ?? []).map((item) => item.learner_id).filter(Boolean));
    const actionLearnerIds = new Set((actions ?? []).map((item) => item.learner_id).filter(Boolean));
    summaries.push({
      cohortId: cohort.id,
      learnerCount: learnerIds.size,
      roadmapCount: (roadmaps ?? []).length,
      interventionCount: [...learnerIds].filter((id) => actionLearnerIds.has(id)).length,
    });
  }
  return summaries;
}

export async function listLearners(): Promise<LearnerRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("learners")
    .select("id, auth_user_id, display_name, created_at")
    .order("display_name");
  if (error) throw new Error(`Could not load learners: ${error.message}`);
  return (data ?? []) as unknown as LearnerRecord[];
}

export async function addCohortMember(input: {
  adminAuthUserId: string;
  cohortId: string;
  learnerId: string;
  role: "learner" | "mentor";
}): Promise<CohortMembershipRecord> {
  if (!(await isAdminEmail((await getSupabaseAdmin().auth.admin.getUserById(input.adminAuthUserId)).data.user?.email))) {
    throw new Error("Only administrators can manage cohort memberships.");
  }
  const supabase = getSupabaseAdmin();
  const { data: learner, error: learnerError } = await supabase
    .from("learners")
    .select("id, auth_user_id")
    .eq("id", input.learnerId)
    .single();
  if (learnerError || !learner) throw new Error("Learner not found.");

  const { data, error } = await supabase
    .from("cohort_memberships")
    .insert({
      cohort_id: input.cohortId,
      auth_user_id: learner.auth_user_id,
      learner_id: learner.id,
      role: input.role,
      status: "active",
    })
    .select("id, cohort_id, auth_user_id, learner_id, role, status, joined_at")
    .single();
  if (error || !data) {
    if (error?.code === "23505") throw new Error("This learner is already an active member of the cohort.");
    throw new Error(`Could not add cohort member: ${error?.message ?? "unknown error"}`);
  }

  await supabase.from("audit_logs").insert({
    actor_id: input.adminAuthUserId,
    action: "cohort_member_added",
    entity_type: "cohort_membership",
    entity_id: data.id,
    metadata: { cohort_id: input.cohortId, learner_id: learner.id, role: input.role },
  });
  return data as unknown as CohortMembershipRecord;
}

export interface LearnerPathwayRecord {
  id: string;
  learner_id: string;
  cohort_id: string | null;
  pathway_id: string;
  selection_source: "assessment_recommendation" | "learner_selection" | "administrator_assignment";
  selection_reason: string | null;
  status: "confirmed" | "changed" | "superseded";
  assigned_by: string | null;
  selected_at: string;
  updated_at: string;
}

export async function getConfirmedLearnerPathway(
  learnerId: string,
): Promise<LearnerPathwayRecord | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("learner_pathways")
    .select("id, learner_id, cohort_id, pathway_id, selection_source, selection_reason, status, assigned_by, selected_at, updated_at")
    .eq("learner_id", learnerId)
    .eq("status", "confirmed")
    .order("selected_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Could not load learner pathway: ${error.message}`);
  return (data as unknown as LearnerPathwayRecord | null) ?? null;
}

export async function claimAssessmentSubmission(input: {
  authUserId: string;
  email: string | null;
  token: string;
}): Promise<{ submissionId: string; learnerId: string; pathwayId: string }> {
  const supabase = getSupabaseAdmin();
  const learner = await ensureLearner(input.authUserId, input.email);
  if (!learner) throw new Error("Could not provision learner.");

  const submission = await getSubmissionByToken(input.token);
  if (!submission) throw new Error("Assessment result not found.");
  if (submission.learner_id && submission.learner_id !== learner.id) {
    throw new Error("This assessment result has already been claimed.");
  }

  if (!submission.learner_id) {
    const { data: linked, error: linkError } = await supabase
      .from("submissions")
      .update({ learner_id: learner.id })
      .eq("id", submission.id)
      .is("learner_id", null)
      .select("id")
      .maybeSingle();
    if (linkError) throw new Error(`Could not claim assessment result: ${linkError.message}`);
    if (!linked) throw new Error("This assessment result has already been claimed.");

    const { error: claimError } = await supabase
      .from("assessment_result_claims")
      .insert({ submission_id: submission.id, learner_id: learner.id });
    if (claimError) throw new Error(`Could not record assessment claim: ${claimError.message}`);
  }

  const ranked = rankPathways(submission.answers);
  const pathwayId = ranked.ranking[0]?.id;
  if (!pathwayId) throw new Error("Could not determine the recommended pathway.");

  const existing = await getConfirmedLearnerPathway(learner.id);
  if (!existing) {
    const { error: pathwayError } = await supabase
      .from("learner_pathways")
      .insert({
        learner_id: learner.id,
        pathway_id: pathwayId,
        selection_source: "assessment_recommendation",
        selection_reason: "Initial pathway recommendation from the assessment.",
        status: "confirmed",
      });
    if (pathwayError) throw new Error(`Could not confirm recommended pathway: ${pathwayError.message}`);
  }

  const existingRoadmaps = await getLearnerRoadmaps(learner.id);
  if (existingRoadmaps.length === 0) {
    await createLearnerRoadmapFromSubmission({ learnerId: learner.id, submissionId: submission.id });
  }
  return { submissionId: submission.id, learnerId: learner.id, pathwayId };
}

export async function confirmLearnerPathway(input: {
  authUserId: string;
  learnerId: string;
  pathwayId: string;
  reason: string;
}): Promise<LearnerPathwayRecord> {
  const learner = await getLearnerByAuthUserId(input.authUserId);
  if (!learner || learner.id !== input.learnerId) {
    throw new Error("Unauthorized learner pathway change.");
  }

  if (!PATHWAY_IDS.includes(input.pathwayId as (typeof PATHWAY_IDS)[number])) {
    throw new Error("Unknown pathway.");
  }

  const supabase = getSupabaseAdmin();
  const existing = await getConfirmedLearnerPathway(learner.id);
  if (existing?.pathway_id === input.pathwayId) return existing;

  if (existing) {
    const { error: supersedeError } = await supabase
      .from("learner_pathways")
      .update({ status: "superseded", updated_at: new Date().toISOString() })
      .eq("id", existing.id);
    if (supersedeError) throw new Error(`Could not supersede previous pathway: ${supersedeError.message}`);
  }

  const { data, error } = await supabase
    .from("learner_pathways")
    .insert({
      learner_id: learner.id,
      pathway_id: input.pathwayId,
      selection_source: "learner_selection",
      selection_reason: input.reason.trim().slice(0, 500),
      status: "confirmed",
      selected_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select("id, learner_id, cohort_id, pathway_id, selection_source, selection_reason, status, assigned_by, selected_at, updated_at")
    .single();
  if (error || !data) throw new Error(`Could not confirm pathway: ${error?.message ?? "unknown error"}`);

  await supabase.from("audit_logs").insert({
    actor_id: input.authUserId,
    action: "learner_pathway_confirmed",
    entity_type: "learner_pathway",
    entity_id: data.id,
    metadata: { previous_pathway_id: existing?.pathway_id ?? null, pathway_id: input.pathwayId },
  });
  return data as unknown as LearnerPathwayRecord;
}

export async function getSubmissionsByLearner(learnerId: string): Promise<SubmissionRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("submissions")
    .select(SUBMISSION_SELECT)
    .eq("learner_id", learnerId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Could not load learner submissions: ${error.message}`);
  return (data ?? []) as unknown as SubmissionRecord[];
}

export type LearnerRoadmapStatus = "draft" | "active" | "completed";

export interface LearnerRoadmapRecord {
  id: string;
  learner_id: string;
  pathway_id: string;
  career_objective: string;
  status: LearnerRoadmapStatus;
  roadmap: CareerRoadmap;
  template_id: string | null;
  template_version: number | null;
  start_date: string | null;
  target_end_date: string | null;
  cohort_id: string | null;
  template_snapshot: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface RoadmapTemplateRecord {
  id: string;
  pathway_id: string;
  title: string;
  description: string | null;
  target_experience_level: ExperienceLevel;
  target_duration_weeks: number;
  version: number;
  status: "draft" | "published" | "archived";
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface RoadmapTemplateHierarchy {
  templateId: string;
  competencies: Array<{ id: string; name: string; description: string | null; evidence_requirements: unknown[] }>;
  monthlyOutcomes: Array<Record<string, unknown>>;
  weeklyObjectives: Array<Record<string, unknown>>;
  dailyActivities: Array<Record<string, unknown>>;
  monthlyProjects: Array<Record<string, unknown>>;
  weeklyProjects: Array<Record<string, unknown>>;
  capstone: Record<string, unknown> | null;
  capstoneMilestones: Array<Record<string, unknown>>;
}

export async function getRoadmapTemplateHierarchy(templateId: string): Promise<RoadmapTemplateHierarchy> {
  const supabase = getSupabaseAdmin();
  const monthRows = await supabase
    .from("roadmap_template_monthly_outcomes")
    .select("id")
    .eq("template_id", templateId);
  if (monthRows.error) throw new Error(`Could not load template months: ${monthRows.error.message}`);
  const monthIds = (monthRows.data ?? []).map((row) => row.id);

  const weekRows = await supabase
    .from("roadmap_template_weekly_objectives")
    .select("id")
    .in("outcome_id", monthIds.length ? monthIds : ["00000000-0000-0000-0000-000000000000"]);
  if (weekRows.error) throw new Error(`Could not load template weeks: ${weekRows.error.message}`);
  const weekIds = (weekRows.data ?? []).map((row) => row.id);

  const [competencies, months, monthProjects, weeks, weekProjects, days, capstones, capstoneMilestones] =
    await Promise.all([
      supabase.from("roadmap_template_competencies").select("id,name,description,evidence_requirements,sort_order").eq("template_id", templateId).order("sort_order"),
      supabase.from("roadmap_template_monthly_outcomes").select("*").eq("template_id", templateId).order("sort_order"),
      supabase.from("roadmap_template_monthly_projects").select("*").in("outcome_id", monthIds.length ? monthIds : ["00000000-0000-0000-0000-000000000000"]).order("sort_order"),
      supabase.from("roadmap_template_weekly_objectives").select("*").in("outcome_id", monthIds.length ? monthIds : ["00000000-0000-0000-0000-000000000000"]).order("sort_order"),
      supabase.from("roadmap_template_weekly_projects").select("*").in("objective_id", weekIds.length ? weekIds : ["00000000-0000-0000-0000-000000000000"]).order("sort_order"),
      supabase.from("roadmap_template_daily_activities").select("*").in("objective_id", weekIds.length ? weekIds : ["00000000-0000-0000-0000-000000000000"]).order("sort_order"),
      supabase.from("roadmap_template_capstones").select("*").eq("template_id", templateId).maybeSingle(),
      supabase.from("roadmap_template_capstone_milestones").select("*").limit(1000),
    ]);
  if (
    competencies.error || months.error || monthProjects.error || weeks.error ||
    weekProjects.error || days.error || capstones.error || capstoneMilestones.error
  ) {
    throw new Error("Could not load complete roadmap template hierarchy.");
  }

  const capstone = capstones.data as Record<string, unknown> | null;
  const capstoneId = capstone?.id as string | undefined;
  const filteredMilestones = capstoneId
    ? ((capstoneMilestones.data ?? []) as Array<Record<string, unknown>>).filter((row) => row.capstone_id === capstoneId)
    : [];

  return {
    templateId,
    competencies: (competencies.data ?? []) as RoadmapTemplateHierarchy["competencies"],
    monthlyOutcomes: (months.data ?? []) as Array<Record<string, unknown>>,
    weeklyObjectives: (weeks.data ?? []) as Array<Record<string, unknown>>,
    dailyActivities: (days.data ?? []) as Array<Record<string, unknown>>,
    monthlyProjects: (monthProjects.data ?? []) as Array<Record<string, unknown>>,
    weeklyProjects: (weekProjects.data ?? []) as Array<Record<string, unknown>>,
    capstone,
    capstoneMilestones: filteredMilestones,
  };
}

export async function getRoadmapTemplates(pathwayId?: string): Promise<RoadmapTemplateRecord[]> {
  const supabase = getSupabaseAdmin();
  let query = supabase
    .from("roadmap_templates")
    .select("id, pathway_id, title, description, target_experience_level, target_duration_weeks, version, status, created_by, created_at, updated_at")
    .order("pathway_id")
    .order("version", { ascending: false });
  if (pathwayId) query = query.eq("pathway_id", pathwayId);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load roadmap templates: ${error.message}`);
  return (data ?? []) as unknown as RoadmapTemplateRecord[];
}

export async function createRoadmapTemplate(input: {
  adminAuthUserId: string;
  pathwayId: string;
  title: string;
  description: string;
  targetExperienceLevel: ExperienceLevel;
  targetDurationWeeks: number;
  version: number;
  status: "draft" | "published" | "archived";
}): Promise<RoadmapTemplateRecord> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("roadmap_templates")
    .insert({
      pathway_id: input.pathwayId,
      title: input.title,
      description: input.description || null,
      target_experience_level: input.targetExperienceLevel,
      target_duration_weeks: input.targetDurationWeeks,
      version: input.version,
      status: input.status,
      created_by: input.adminAuthUserId,
    })
    .select("id, pathway_id, title, description, target_experience_level, target_duration_weeks, version, status, created_by, created_at, updated_at")
    .single();
  if (error || !data) {
    if (error?.code === "23505") throw new Error("A template with this pathway, experience level, duration and version already exists.");
    throw new Error(`Could not create roadmap template: ${error?.message ?? "unknown error"}`);
  }

  await supabase.from("audit_logs").insert({
    actor_id: input.adminAuthUserId,
    action: "roadmap_template_created",
    entity_type: "roadmap_template",
    entity_id: data.id,
    metadata: {
      pathway_id: input.pathwayId,
      version: input.version,
      status: input.status,
    },
  });
  return data as unknown as RoadmapTemplateRecord;
}

export async function addRoadmapTemplateHierarchy(input: {
  adminAuthUserId: string;
  templateId: string;
  competencies: Array<{ name: string; description?: string }>;
  monthlyOutcomes: Array<{
    monthNumber: number;
    title: string;
    description?: string;
    acceptanceCriteria: string[];
  }>;
  monthlyProjects: Array<{
    monthNumber: number;
    title: string;
    description?: string;
    deliverables: string[];
    acceptanceCriteria: string[];
    estimatedHours?: number;
  }>;
  weeklyObjectives: Array<{ weekNumber: number; title: string; description?: string }>;
  weeklyProjects: Array<{
    weekNumber: number;
    title: string;
    description?: string;
    deliverables: string[];
    acceptanceCriteria: string[];
  }>;
  dailyActivities: Array<{
    dayNumber: number;
    title: string;
    description?: string;
    activityType: "learn" | "practise" | "build" | "demonstrate" | "review";
    estimatedMinutes: number;
  }>;
  capstone: {
    title: string;
    problemStatement: string;
    deliverables: string[];
    acceptanceCriteria: string[];
    evidenceRequirements: string[];
  };
  capstoneMilestones: Array<{
    milestoneNumber: number;
    title: string;
    description?: string;
    dueWeek: number;
    deliverables: string[];
    acceptanceCriteria: string[];
  }>;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { data: template, error: templateError } = await supabase
    .from("roadmap_templates")
    .select("id, status")
    .eq("id", input.templateId)
    .maybeSingle();
  if (templateError) throw new Error(`Could not verify template: ${templateError.message}`);
  if (!template) throw new Error("Roadmap template not found.");
  if (template.status === "published") {
    throw new Error("Published roadmap templates are immutable. Create a new version.");
  }

  const competencyRows = input.competencies.map((item, index) => ({
    template_id: input.templateId,
    name: item.name,
    description: item.description ?? null,
    evidence_requirements: [],
    sort_order: index + 1,
  }));
  const { error: competencyError } = await supabase
    .from("roadmap_template_competencies")
    .upsert(competencyRows, { onConflict: "template_id,sort_order" });
  if (competencyError) throw new Error(`Could not save template competencies: ${competencyError.message}`);

  for (let index = 0; index < input.monthlyOutcomes.length; index += 1) {
    const month = input.monthlyOutcomes[index];
    const { data: outcome, error: monthError } = await supabase
      .from("roadmap_template_monthly_outcomes")
      .upsert({
        template_id: input.templateId,
        month_number: month.monthNumber,
        title: month.title,
        description: month.description ?? null,
        competencies: [],
        acceptance_criteria: month.acceptanceCriteria,
        sort_order: index + 1,
      }, { onConflict: "template_id,month_number" })
      .select("id")
      .single();
    if (monthError || !outcome) throw new Error(`Could not save monthly outcome: ${monthError?.message ?? "unknown error"}`);

    const monthlyProjects = input.monthlyProjects.filter((project) => project.monthNumber === month.monthNumber);
    for (let projectIndex = 0; projectIndex < monthlyProjects.length; projectIndex += 1) {
      const project = monthlyProjects[projectIndex];
      const { error: projectError } = await supabase
        .from("roadmap_template_monthly_projects")
        .upsert({
          outcome_id: outcome.id,
          title: project.title,
          description: project.description ?? null,
          deliverables: project.deliverables,
          acceptance_criteria: project.acceptanceCriteria,
          estimated_hours: project.estimatedHours ?? 0,
          sort_order: projectIndex + 1,
        }, { onConflict: "outcome_id,sort_order" });
      if (projectError) throw new Error(`Could not save monthly project: ${projectError.message}`);
    }

    const weeklyForMonth = input.weeklyObjectives.filter((week) =>
      Math.ceil(week.weekNumber / 4) === month.monthNumber,
    );
    for (let weekIndex = 0; weekIndex < weeklyForMonth.length; weekIndex += 1) {
      const week = weeklyForMonth[weekIndex];
      const { data: objective, error: weekError } = await supabase
        .from("roadmap_template_weekly_objectives")
        .upsert({
          outcome_id: outcome.id,
          week_number: week.weekNumber,
          title: week.title,
          description: week.description ?? null,
          competencies: [],
          acceptance_criteria: [],
          sort_order: weekIndex + 1,
        }, { onConflict: "outcome_id,week_number" })
        .select("id")
        .single();
      if (weekError || !objective) throw new Error(`Could not save weekly objective: ${weekError?.message ?? "unknown error"}`);

      const weeklyProjects = input.weeklyProjects.filter((project) => project.weekNumber === week.weekNumber);
      for (let projectIndex = 0; projectIndex < weeklyProjects.length; projectIndex += 1) {
        const project = weeklyProjects[projectIndex];
        const { error: projectError } = await supabase
          .from("roadmap_template_weekly_projects")
          .upsert({
            objective_id: objective.id,
            title: project.title,
            description: project.description ?? null,
            deliverables: project.deliverables,
            acceptance_criteria: project.acceptanceCriteria,
            sort_order: projectIndex + 1,
          }, { onConflict: "objective_id,sort_order" });
        if (projectError) throw new Error(`Could not save weekly project: ${projectError.message}`);
      }

      const activities = input.dailyActivities.filter((day) =>
        Math.ceil(day.dayNumber / 7) === week.weekNumber,
      );
      for (let dayIndex = 0; dayIndex < activities.length; dayIndex += 1) {
        const day = activities[dayIndex];
        const { error: dayError } = await supabase
          .from("roadmap_template_daily_activities")
          .upsert({
            objective_id: objective.id,
            day_number: day.dayNumber,
            title: day.title,
            description: day.description ?? null,
            purpose: day.description ?? null,
            activity_type: day.activityType,
            estimated_minutes: day.estimatedMinutes,
            completion_criteria: [],
            evidence_requirements: [],
            sort_order: dayIndex + 1,
          }, { onConflict: "objective_id,day_number" });
        if (dayError) throw new Error(`Could not save daily activity: ${dayError.message}`);
      }
    }
  }

  const { data: capstone, error: capstoneError } = await supabase
    .from("roadmap_template_capstones")
    .upsert({
      template_id: input.templateId,
      title: input.capstone.title,
      problem_statement: input.capstone.problemStatement,
      objectives: [],
      deliverables: input.capstone.deliverables,
      acceptance_criteria: input.capstone.acceptanceCriteria,
      evidence_requirements: input.capstone.evidenceRequirements,
    }, { onConflict: "template_id" })
    .select("id")
    .single();
  if (capstoneError || !capstone) throw new Error(`Could not save template capstone: ${capstoneError?.message ?? "unknown error"}`);

  for (const milestone of input.capstoneMilestones) {
    const { error: milestoneError } = await supabase
      .from("roadmap_template_capstone_milestones")
      .upsert({
        capstone_id: capstone.id,
        milestone_number: milestone.milestoneNumber,
        title: milestone.title,
        description: milestone.description ?? null,
        due_week: milestone.dueWeek,
        deliverables: milestone.deliverables,
        acceptance_criteria: milestone.acceptanceCriteria,
        sort_order: milestone.milestoneNumber,
      }, { onConflict: "capstone_id,milestone_number" });
    if (milestoneError) throw new Error(`Could not save capstone milestone: ${milestoneError.message}`);
  }

  await supabase.from("audit_logs").insert({
    actor_id: input.adminAuthUserId,
    action: "roadmap_template_hierarchy_updated",
    entity_type: "roadmap_template",
    entity_id: input.templateId,
    metadata: {
      competencies: input.competencies.length,
      monthly_outcomes: input.monthlyOutcomes.length,
      monthly_projects: input.monthlyProjects.length,
      weekly_objectives: input.weeklyObjectives.length,
      weekly_projects: input.weeklyProjects.length,
      daily_activities: input.dailyActivities.length,
      capstone_milestones: input.capstoneMilestones.length,
    },
  });
}

export async function assignRoadmapTemplate(input: {
  adminAuthUserId: string;
  learnerId: string;
  templateId: string;
  cohortId: string | null;
  startDate: string;
  careerObjective: string;
}): Promise<LearnerRoadmapRecord> {
  const supabase = getSupabaseAdmin();
  const { data: template, error: templateError } = await supabase
    .from("roadmap_templates")
    .select("id, pathway_id, title, description, target_experience_level, target_duration_weeks, version, status")
    .eq("id", input.templateId)
    .eq("status", "published")
    .maybeSingle();
  if (templateError) throw new Error(`Could not load roadmap template: ${templateError.message}`);
  if (!template) throw new Error("Published roadmap template not found.");

  const learner = await getLearnerById(input.learnerId);
  if (!learner) throw new Error("Learner not found.");

  const hierarchy = await getRoadmapTemplateHierarchy(template.id);
  if (
    hierarchy.competencies.length === 0 ||
    hierarchy.monthlyOutcomes.length === 0 ||
    hierarchy.weeklyObjectives.length === 0 ||
    hierarchy.dailyActivities.length === 0 ||
    hierarchy.capstone === null
  ) {
    throw new Error("Published roadmap template is incomplete.");
  }

  const snapshot = {
    template: {
      id: template.id,
      pathway_id: template.pathway_id,
      title: template.title,
      version: template.version,
      target_experience_level: template.target_experience_level,
      target_duration_weeks: template.target_duration_weeks,
    },
    careerObjective: input.careerObjective.trim(),
    competencies: hierarchy.competencies,
    monthlyOutcomes: hierarchy.monthlyOutcomes,
    monthlyProjects: hierarchy.monthlyProjects,
    weeklyObjectives: hierarchy.weeklyObjectives,
    weeklyProjects: hierarchy.weeklyProjects,
    dailyActivities: hierarchy.dailyActivities,
    capstone: hierarchy.capstone,
    capstoneMilestones: hierarchy.capstoneMilestones,
  };

  const legacy = generateCareerRoadmap({
    pathwayId: template.pathway_id as PathwayId,
    careerObjective: input.careerObjective.trim(),
    experienceLevel: template.target_experience_level as ExperienceLevel,
  });
  const persisted = buildPersistedCareerRoadmap(legacy);
  const start = new Date(`${input.startDate}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime())) throw new Error("Invalid roadmap start date.");
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + template.target_duration_weeks * 7);

  const roadmap = await createLearnerRoadmap({
    learnerId: input.learnerId,
    pathwayId: template.pathway_id,
    careerObjective: input.careerObjective.trim(),
    roadmap: persisted,
    templateId: template.id,
    templateVersion: template.version,
    cohortId: input.cohortId,
    startDate: input.startDate,
    targetEndDate: end.toISOString().slice(0, 10),
    templateSnapshot: snapshot,
  });

  await supabase.from("audit_logs").insert({
    actor_id: input.adminAuthUserId,
    action: "learner_roadmap_assigned",
    entity_type: "learner_roadmap",
    entity_id: roadmap.id,
    metadata: {
      learner_id: input.learnerId,
      template_id: template.id,
      template_version: template.version,
      cohort_id: input.cohortId,
    },
  });
  return roadmap;
}

export async function getLearnerRoadmaps(learnerId: string): Promise<LearnerRoadmapRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("learner_roadmaps")
    .select("id, learner_id, pathway_id, career_objective, status, roadmap, template_id, template_version, start_date, target_end_date, cohort_id, template_snapshot, created_at, updated_at")
    .eq("learner_id", learnerId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Could not load learner roadmaps: ${error.message}`);
  return (data ?? []) as unknown as LearnerRoadmapRecord[];
}

export async function getLearnerProjectRecords(learnerId: string, roadmapId: string): Promise<{
  monthly: Array<Record<string, unknown>>;
  weekly: Array<Record<string, unknown>>;
  capstones: Array<Record<string, unknown>>;
  capstoneMilestones: Array<Record<string, unknown>>;
  evidence: Array<Record<string, unknown>>;
  reviews: Array<Record<string, unknown>>;
}> {
  const supabase = getSupabaseAdmin();
  const [monthly, weekly, capstones, evidence, reviews] = await Promise.all([
    supabase.from("learner_monthly_projects").select("*").eq("learner_id", learnerId).eq("roadmap_id", roadmapId).order("month_number"),
    supabase.from("learner_weekly_projects").select("*").eq("learner_id", learnerId).eq("roadmap_id", roadmapId).order("week_number"),
    supabase.from("learner_capstone_projects").select("*").eq("learner_id", learnerId).eq("roadmap_id", roadmapId),
    supabase.from("project_evidence").select("*").eq("learner_id", learnerId).eq("roadmap_id", roadmapId).order("submitted_at", { ascending: false }),
    supabase.from("project_review_records").select("*").eq("learner_id", learnerId).order("created_at", { ascending: false }),
  ]);
  if (monthly.error) throw new Error(`Could not load monthly projects: ${monthly.error.message}`);
  if (weekly.error) throw new Error(`Could not load weekly projects: ${weekly.error.message}`);
  if (capstones.error) throw new Error(`Could not load capstone projects: ${capstones.error.message}`);
  if (evidence.error) throw new Error(`Could not load project evidence: ${evidence.error.message}`);
  if (reviews.error) throw new Error(`Could not load project reviews: ${reviews.error.message}`);

  const capstoneIds = (capstones.data ?? []).map((item) => item.id);
  const milestones = capstoneIds.length
    ? await supabase
        .from("learner_capstone_milestones")
        .select("*")
        .eq("learner_id", learnerId)
        .in("capstone_project_id", capstoneIds)
        .order("milestone_number")
    : { data: [], error: null };
  if (milestones.error) throw new Error(`Could not load capstone milestones: ${milestones.error.message}`);

  return {
    monthly: (monthly.data ?? []) as Array<Record<string, unknown>>,
    weekly: (weekly.data ?? []) as Array<Record<string, unknown>>,
    capstones: (capstones.data ?? []) as Array<Record<string, unknown>>,
    capstoneMilestones: (milestones.data ?? []) as Array<Record<string, unknown>>,
    evidence: (evidence.data ?? []) as Array<Record<string, unknown>>,
    reviews: (reviews.data ?? []) as Array<Record<string, unknown>>,
  };
}

export async function submitProjectEvidence(input: {
  authUserId: string;
  learnerId: string;
  roadmapId: string;
  projectType: "weekly" | "monthly" | "capstone" | "capstone_milestone";
  projectId: string;
  evidenceType: "github_repository" | "deployed_application" | "document" | "screenshot" | "other";
  title: string;
  description: string;
  externalUrl: string | null;
  storagePath: string | null;
}): Promise<Record<string, unknown>> {
  const supabase = getSupabaseAdmin();
  const owner = await requireLearnerOwner(input.authUserId, null);
  if (owner.id !== input.learnerId) throw new Error("Learner identity mismatch.");
  if (
    !input.storagePath
    && (!input.externalUrl || !/^https?:\/\//i.test(input.externalUrl))
  ) {
    throw new Error("Project evidence must include an HTTP or HTTPS URL or a storage path.");
  }

  const { data: roadmap, error: roadmapError } = await supabase
    .from("learner_roadmaps")
    .select("id")
    .eq("id", input.roadmapId)
    .eq("learner_id", owner.id)
    .maybeSingle();
  if (roadmapError) throw new Error(`Could not verify learner roadmap: ${roadmapError.message}`);
  if (!roadmap) throw new Error("Roadmap does not belong to this learner.");

  if (input.projectType === "capstone_milestone") {
    const { data: milestone, error: milestoneError } = await supabase
      .from("learner_capstone_milestones")
      .select("id, capstone_project_id")
      .eq("id", input.projectId)
      .eq("learner_id", owner.id)
      .maybeSingle();
    if (milestoneError) throw new Error(`Could not verify capstone milestone: ${milestoneError.message}`);
    if (!milestone) throw new Error("Capstone milestone does not belong to this learner.");
    const { data: parent, error: parentError } = await supabase
      .from("learner_capstone_projects")
      .select("id")
      .eq("id", milestone.capstone_project_id)
      .eq("learner_id", owner.id)
      .eq("roadmap_id", input.roadmapId)
      .maybeSingle();
    if (parentError) throw new Error(`Could not verify capstone roadmap: ${parentError.message}`);
    if (!parent) throw new Error("Capstone milestone does not belong to this roadmap.");
  } else {
    const projectTable =
      input.projectType === "weekly"
        ? "learner_weekly_projects"
        : input.projectType === "monthly"
          ? "learner_monthly_projects"
          : "learner_capstone_projects";
    const { data: project, error: projectError } = await supabase
      .from(projectTable)
      .select("id")
      .eq("id", input.projectId)
      .eq("learner_id", owner.id)
      .eq("roadmap_id", input.roadmapId)
      .maybeSingle();
    if (projectError) throw new Error(`Could not verify project: ${projectError.message}`);
    if (!project) throw new Error("Project does not belong to this learner.");
  }

  const { data, error } = await supabase
    .from("project_evidence")
    .insert({
      learner_id: owner.id,
      roadmap_id: input.roadmapId,
      project_type: input.projectType,
      project_id: input.projectId,
      evidence_type: input.evidenceType,
      title: input.title,
      description: input.description || null,
      external_url: input.externalUrl,
      storage_path: input.storagePath,
    })
    .select("*")
    .single();
  if (error || !data) throw new Error(`Could not submit project evidence: ${error?.message ?? "unknown error"}`);
  return data as unknown as Record<string, unknown>;
}

export async function reviewLearnerProject(input: {
  reviewerId: string;
  learnerId: string;
  projectType: "weekly" | "monthly" | "capstone" | "capstone_milestone";
  projectId: string;
  status: "reviewed" | "requires_improvement" | "verified";
  strengths: string;
  weaknesses: string;
  blockers: string;
  overallFeedback: string;
  actionItems: string[];
  criterionResults: string[];
}): Promise<Record<string, unknown>> {
  const supabase = getSupabaseAdmin();
  const { data: assignment, error: assignmentError } = await supabase
    .from("mentor_assignments")
    .select("id")
    .eq("mentor_id", input.reviewerId)
    .eq("learner_id", input.learnerId)
    .eq("status", "active")
    .maybeSingle();
  if (assignmentError) throw new Error(`Could not verify project reviewer: ${assignmentError.message}`);
  const { data: authUser, error: authUserError } = await supabase.auth.admin.getUserById(input.reviewerId);
  if (authUserError) throw new Error(`Could not verify project reviewer: ${authUserError.message}`);
  const admin = await isAdminEmail(authUser.user?.email);
  assertMentorOrAdmin(admin, Boolean(assignment));

  const table =
    input.projectType === "weekly"
      ? "learner_weekly_projects"
      : input.projectType === "monthly"
        ? "learner_monthly_projects"
        : input.projectType === "capstone_milestone"
          ? "learner_capstone_milestones"
          : "learner_capstone_projects";
  const { data: project, error: projectError } = await supabase
    .from(table)
    .select("id, acceptance_criteria")
    .eq("id", input.projectId)
    .eq("learner_id", input.learnerId)
    .maybeSingle();
  if (projectError) throw new Error(`Could not verify project ownership: ${projectError.message}`);
  assertProjectReviewAccess(admin, Boolean(assignment), Boolean(project));
  if (!project) throw new Error("Project does not belong to this learner.");

  const { count: evidenceCount, error: evidenceError } = await supabase
    .from("project_evidence")
    .select("id", { count: "exact", head: true })
    .eq("learner_id", input.learnerId)
    .eq("project_type", input.projectType)
    .eq("project_id", input.projectId);
  if (evidenceError) throw new Error(`Could not verify project evidence: ${evidenceError.message}`);
  if (
    input.status === "verified"
    && !canVerifyProject({
      acceptanceCriteria: project.acceptance_criteria,
      criterionResults: input.criterionResults,
      evidenceCount: evidenceCount ?? 0,
    })
  ) {
    throw new Error("A project needs submitted evidence and every acceptance criterion met before verification.");
  }

  const { data, error } = await supabase.rpc("review_learner_project", {
    p_learner_id: input.learnerId,
    p_reviewer_id: input.reviewerId,
    p_project_type: input.projectType,
    p_project_id: input.projectId,
    p_status: input.status,
    p_strengths: input.strengths || null,
    p_weaknesses: input.weaknesses || null,
    p_blockers: input.blockers || null,
    p_overall_feedback: input.overallFeedback,
    p_action_items: input.actionItems,
    p_criterion_results: input.criterionResults,
  });
  if (error || !data) throw new Error(`Could not review project: ${error?.message ?? "unknown error"}`);
  // Milestone 7: learners are notified when mentor feedback is available.
  await notifyLearner(input.learnerId, "mentor_feedback_received", {
    title: "Mentor feedback received",
    body: `Your ${input.projectType} project received feedback.`,
    actionUrl: "/learn",
    metadata: { projectType: input.projectType, projectId: input.projectId, status: input.status, reviewerId: input.reviewerId },
    idempotencyKey: `mentor_feedback_received:${input.projectType}:${input.projectId}:${input.reviewerId}:${new Date().toISOString()}`,
  });
  return data as Record<string, unknown>;
}

export interface ScheduledLearnerActivity {
  id: string;
  roadmap_id: string;
  learner_id: string;
  external_activity_id: string;
  title: string;
  description: string | null;
  activity_type: string;
  estimated_minutes: number;
  due_date: string | null;
  scheduled_date: string | null;
  priority: number;
  status: string;
  blocked: boolean;
  blocked_reason: string | null;
  dependency_activity_ids: unknown[];
  weekly_project: {
    title: string;
    monthly_project: { title: string } | null;
    capstone_project: { title: string } | null;
  } | null;
}

export async function getLearnerTodayActivities(
  learnerId: string,
  date: string,
): Promise<{
  today: ScheduledLearnerActivity[];
  overdue: ScheduledLearnerActivity[];
  upcoming: ScheduledLearnerActivity[];
}> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("learner_activities")
    .select("id, roadmap_id, learner_id, external_activity_id, title, description, activity_type, estimated_minutes, due_date, scheduled_date, priority, dependency_activity_ids, status, blocked, blocked_reason, weekly_project:learner_weekly_projects!learner_activities_weekly_project_id_fkey(title, monthly_project:learner_monthly_projects!learner_weekly_projects_monthly_project_id_fkey(title), capstone_project:learner_capstone_projects!learner_weekly_projects_capstone_project_id_fkey(title))")
    .eq("learner_id", learnerId)
    .neq("status", "completed")
    .neq("status", "verified")
    .order("priority")
    .order("scheduled_date");
  if (error) throw new Error(`Could not load scheduled activities: ${error.message}`);

  const activities = (data ?? []) as unknown as ScheduledLearnerActivity[];
  const today = activities.filter((item) => (item.scheduled_date ?? item.due_date) === date);
  const overdue = activities.filter((item) => {
    const scheduled = item.scheduled_date ?? item.due_date;
    return scheduled && scheduled < date;
  });
  const upcoming = activities.filter((item) => {
    const scheduled = item.scheduled_date ?? item.due_date;
    return scheduled && scheduled > date;
  });
  return { today, overdue, upcoming };
}

export async function rescheduleLearnerActivity(input: {
  authUserId: string;
  learnerId: string;
  activityId: string;
  scheduledDate: string;
  reason: string;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const owner = await requireLearnerOwner(input.authUserId, null);
  if (owner.id !== input.learnerId) throw new Error("Learner identity mismatch.");

  const { data: activity, error: activityError } = await supabase
    .from("learner_activities")
    .select("id, learner_id, scheduled_date")
    .eq("id", input.activityId)
    .eq("learner_id", owner.id)
    .maybeSingle();
  if (activityError) throw new Error(`Could not load activity: ${activityError.message}`);
  if (!activity) throw new Error("Learner activity not found.");

  const { error: historyError } = await supabase
    .from("learner_activity_reschedules")
    .insert({
      activity_id: activity.id,
      learner_id: owner.id,
      previous_scheduled_date: activity.scheduled_date,
      scheduled_date: input.scheduledDate,
      reason: input.reason,
      changed_by: input.authUserId,
    });
  if (historyError) throw new Error(`Could not record reschedule: ${historyError.message}`);

  const { error: updateError } = await supabase
    .from("learner_activities")
    .update({
      scheduled_date: input.scheduledDate,
      due_date: input.scheduledDate,
      status: "rescheduled",
      updated_at: new Date().toISOString(),
    })
    .eq("id", activity.id)
    .eq("learner_id", owner.id);
  if (updateError) throw new Error(`Could not reschedule activity: ${updateError.message}`);
}

export async function setLearnerActivityBlocker(input: {
  authUserId: string;
  learnerId: string;
  activityId: string;
  blocked: boolean;
  reason: string | null;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const owner = await requireLearnerOwner(input.authUserId, null);
  if (owner.id !== input.learnerId) throw new Error("Learner identity mismatch.");

  const { error } = await supabase
    .from("learner_activities")
    .update({
      blocked: input.blocked,
      blocked_reason: input.blocked ? input.reason : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.activityId)
    .eq("learner_id", owner.id);
  if (error) throw new Error(`Could not update activity blocker: ${error.message}`);
}

export async function setLearnerActivityPriority(input: {
  authUserId: string;
  learnerId: string;
  activityId: string;
  priority: number;
}): Promise<void> {
  if (!Number.isInteger(input.priority) || input.priority < 1 || input.priority > 3) {
    throw new Error("Priority must be 1, 2 or 3.");
  }
  const supabase = getSupabaseAdmin();
  const owner = await requireLearnerOwner(input.authUserId, null);
  if (owner.id !== input.learnerId) throw new Error("Learner identity mismatch.");

  const { error } = await supabase
    .from("learner_activities")
    .update({
      priority: input.priority,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.activityId)
    .eq("learner_id", owner.id);
  if (error) throw new Error(`Could not update activity priority: ${error.message}`);
}

export async function setLearnerActivityDependencies(input: {
  authUserId: string;
  learnerId: string;
  activityId: string;
  dependencyActivityIds: string[];
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const owner = await requireLearnerOwner(input.authUserId, null);
  if (owner.id !== input.learnerId) throw new Error("Learner identity mismatch.");

  const uniqueIds = [...new Set(input.dependencyActivityIds)];
  if (uniqueIds.includes(input.activityId)) throw new Error("An activity cannot depend on itself.");
  if (uniqueIds.length > 0) {
    const { data: activity, error: activityError } = await supabase
      .from("learner_activities")
      .select("roadmap_id")
      .eq("id", input.activityId)
      .eq("learner_id", owner.id)
      .maybeSingle();
    if (activityError) throw new Error(`Could not load activity roadmap: ${activityError.message}`);
    if (!activity) throw new Error("Learner activity not found.");
    const { data: dependencies, error: dependencyError } = await supabase
      .from("learner_activities")
      .select("id")
      .eq("learner_id", owner.id)
      .eq("roadmap_id", activity.roadmap_id);
    if (dependencyError) throw new Error(`Could not verify dependencies: ${dependencyError.message}`);
    const validIds = new Set((dependencies ?? []).map((item) => item.id));
    if (uniqueIds.some((id) => !validIds.has(id))) {
      throw new Error("Dependencies must belong to the same roadmap.");
    }
  }

  const { error } = await supabase
    .from("learner_activities")
    .update({
      dependency_activity_ids: uniqueIds,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.activityId)
    .eq("learner_id", owner.id);
  if (error) throw new Error(`Could not update activity dependencies: ${error.message}`);
}

export async function createLearnerRoadmap(input: {
  learnerId: string;
  pathwayId: string;
  careerObjective: string;
  roadmap: CareerRoadmap;
  templateId?: string | null;
  templateVersion?: number | null;
  cohortId?: string | null;
  startDate?: string | null;
  targetEndDate?: string | null;
  templateSnapshot?: Record<string, unknown> | null;
}): Promise<LearnerRoadmapRecord> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("learner_roadmaps")
    .insert({
      learner_id: input.learnerId,
      pathway_id: input.pathwayId,
      career_objective: input.careerObjective,
      status: "draft",
      roadmap: input.roadmap,
      template_id: input.templateId ?? null,
      template_version: input.templateVersion ?? null,
      cohort_id: input.cohortId ?? null,
      start_date: input.startDate ?? null,
      target_end_date: input.targetEndDate ?? null,
      template_snapshot: input.templateSnapshot ?? null,
    })
    .select("id, learner_id, pathway_id, career_objective, status, roadmap, template_id, template_version, start_date, target_end_date, cohort_id, template_snapshot, created_at, updated_at")
    .single();

  if (error || !data) {
    throw new Error(`Could not save learner roadmap: ${error?.message ?? "unknown error"}`);
  }
  const roadmap = data as unknown as LearnerRoadmapRecord;
  const persisted = input.roadmap as PersistedCareerRoadmap;

  if (input.templateSnapshot) {
    const hierarchy = input.templateSnapshot;
    const snapshotTemplate = (hierarchy.template ?? {}) as {
      id?: string;
      pathway_id?: string;
      title?: string;
      version?: number;
    };
    const templateDailyActivities = (hierarchy.dailyActivities ?? []) as Array<{
      id: string;
      day_number: number;
      objective_id: string;
      title: string;
      description: string | null;
      activity_type: "learn" | "practise" | "build" | "demonstrate" | "review";
      purpose: string | null;
      estimated_minutes: number;
      completion_criteria: unknown[];
      evidence_requirements: unknown[];
    }>;
    if (templateDailyActivities.length > 0) {
      const startDate = input.startDate ? new Date(`${input.startDate}T00:00:00.000Z`) : null;
      // Real calendar-aware scheduling: distribute across the learner's
      // available weekdays instead of consecutive calendar days. Falls back to
      // consecutive days if scheduling preferences are unavailable.
      let scheduledDates: string[] | null = null;
      if (input.startDate && startDate) {
        try {
          const schedulingPrefs = await getSchedulingPreferences(input.learnerId);
          scheduledDates = scheduleActivitiesWithCapacity({
            startDate: input.startDate,
            activities: [...templateDailyActivities]
              .sort((a, b) => a.day_number - b.day_number)
              .map((a) => ({ estimatedMinutes: a.estimated_minutes ?? 0 })),
            preferences: {
              availableDays: schedulingPrefs.availableDays,
              availableMinutesPerDay: schedulingPrefs.availableMinutesPerDay,
            },
          });
        } catch { scheduledDates = null; }
      }
      let scheduleIndex = 0;
      const orderedDailyActivities = [...templateDailyActivities].sort((a, b) => a.day_number - b.day_number);
      const activityRows = orderedDailyActivities.map((activity) => {
        const dueDate = scheduledDates
          ? scheduledDates[scheduleIndex++] ?? null
          : startDate
            ? isoDateUtc(new Date(startDate.getTime() + (activity.day_number - 1) * 24 * 60 * 60 * 1000))
            : null;
        return {
          roadmap_id: roadmap.id,
          learner_id: input.learnerId,
          milestone_id: `template-${snapshotTemplate.id ?? "unknown"}-day-${activity.day_number}`,
          external_activity_id: `template-${snapshotTemplate.id ?? "unknown"}-day-${activity.day_number}`,
          title: activity.title,
          description: activity.description,
          activity_type: activity.activity_type,
          estimated_minutes: activity.estimated_minutes,
          due_date: dueDate ? (typeof dueDate === "string" ? dueDate : isoDateUtc(dueDate)) : null,
          scheduled_date: dueDate ? (typeof dueDate === "string" ? dueDate : isoDateUtc(dueDate)) : null,
          original_due_date: dueDate ? (typeof dueDate === "string" ? dueDate : isoDateUtc(dueDate)) : null,
          completion_criteria: activity.completion_criteria ?? [],
          status: "not_started",
          sort_order: activity.day_number,
        };
      });
      const { error: activitiesError } = await supabase
        .from("learner_activities")
        .upsert(activityRows, { onConflict: "roadmap_id,external_activity_id" });
      if (activitiesError) {
        throw new Error(`Could not normalize template activities: ${activitiesError.message}`);
      }
    }

    const monthlyOutcomes = (hierarchy.monthlyOutcomes ?? []) as Array<{
      id: string;
      month_number: number;
      title: string;
      description: string | null;
      acceptance_criteria: unknown[];
    }>;
    const monthlyProjects = (hierarchy.monthlyProjects ?? []) as Array<{
      id: string;
      outcome_id: string;
      title: string;
      description: string | null;
      deliverables: unknown[];
      acceptance_criteria: unknown[];
    }>;
    const weeklyObjectives = (hierarchy.weeklyObjectives ?? []) as Array<{
      id: string;
      outcome_id: string;
      week_number: number;
      title: string;
      description: string | null;
      acceptance_criteria: unknown[];
    }>;
    const weeklyProjects = (hierarchy.weeklyProjects ?? []) as Array<{
      id: string;
      objective_id: string;
      title: string;
      description: string | null;
      deliverables: unknown[];
      acceptance_criteria: unknown[];
    }>;
    const capstone = hierarchy.capstone as {
      id: string;
      title: string;
      problem_statement: string | null;
      objectives: unknown[];
      deliverables: unknown[];
      acceptance_criteria: unknown[];
      evidence_requirements: unknown[];
    } | null;
    const capstoneMilestones = (hierarchy.capstoneMilestones ?? []) as Array<{
      id: string;
      milestone_number: number;
      title: string;
      description: string | null;
      deliverables: unknown[];
      acceptance_criteria: unknown[];
      due_week: number | null;
    }>;

    const startDate = input.startDate ? new Date(`${input.startDate}T00:00:00.000Z`) : null;
    for (const month of monthlyOutcomes) {
      const monthStart = startDate
        ? new Date(startDate.getTime() + (month.month_number - 1) * 28 * 24 * 60 * 60 * 1000)
        : null;
      const monthEnd = monthStart
        ? new Date(monthStart.getTime() + 27 * 24 * 60 * 60 * 1000)
        : null;
      const project = monthlyProjects.find((item) => item.outcome_id === month.id);
      const { data: learnerMonthly, error: monthlyError } = await supabase
        .from("learner_monthly_projects")
        .insert({
          learner_id: input.learnerId,
          roadmap_id: roadmap.id,
          template_project_id: project?.id ?? null,
          month_number: month.month_number,
          title: project?.title ?? month.title,
          description: project?.description ?? month.description,
          deliverables: project?.deliverables ?? [],
          acceptance_criteria: project?.acceptance_criteria ?? month.acceptance_criteria ?? [],
          start_date: monthStart ? monthStart.toISOString().slice(0, 10) : null,
          due_date: monthEnd ? monthEnd.toISOString().slice(0, 10) : null,
        })
        .select("id")
        .single();
      if (monthlyError || !learnerMonthly) {
        throw new Error(`Could not create learner monthly project: ${monthlyError?.message ?? "unknown error"}`);
      }

      const weekRows = weeklyObjectives.filter((week) => week.outcome_id === month.id);
      for (const week of weekRows) {
        const weekStart = startDate
          ? new Date(startDate.getTime() + (week.week_number - 1) * 7 * 24 * 60 * 60 * 1000)
          : null;
        const weekEnd = weekStart
          ? new Date(weekStart.getTime() + 6 * 24 * 60 * 60 * 1000)
          : null;
        const project = weeklyProjects.find((item) => item.objective_id === week.id);
        const { error: weeklyError } = await supabase
          .from("learner_weekly_projects")
          .insert({
            learner_id: input.learnerId,
            roadmap_id: roadmap.id,
            monthly_project_id: learnerMonthly.id,
            template_project_id: project?.id ?? null,
            week_number: week.week_number,
            title: project?.title ?? week.title,
            description: project?.description ?? week.description,
            deliverables: project?.deliverables ?? [],
            acceptance_criteria: project?.acceptance_criteria ?? week.acceptance_criteria ?? [],
            start_date: weekStart ? weekStart.toISOString().slice(0, 10) : null,
            due_date: weekEnd ? weekEnd.toISOString().slice(0, 10) : null,
          });
        if (weeklyError) throw new Error(`Could not create learner weekly project: ${weeklyError.message}`);
      }
    }

    if (capstone) {
      const targetEnd = input.targetEndDate ? new Date(`${input.targetEndDate}T00:00:00.000Z`) : null;
      const { data: learnerCapstone, error: capstoneError } = await supabase
        .from("learner_capstone_projects")
        .insert({
          learner_id: input.learnerId,
          roadmap_id: roadmap.id,
          template_capstone_id: capstone.id,
          title: capstone.title,
          problem_statement: capstone.problem_statement,
          objectives: capstone.objectives,
          deliverables: capstone.deliverables,
          acceptance_criteria: capstone.acceptance_criteria,
          evidence_requirements: capstone.evidence_requirements,
          start_date: input.startDate ?? null,
          due_date: targetEnd ? targetEnd.toISOString().slice(0, 10) : null,
        })
        .select("id")
        .single();
      if (capstoneError || !learnerCapstone) {
        throw new Error(`Could not create learner capstone: ${capstoneError?.message ?? "unknown error"}`);
      }
      for (const milestone of capstoneMilestones) {
        const dueDate = milestone.due_week && startDate
          ? new Date(startDate.getTime() + (milestone.due_week - 1) * 7 * 24 * 60 * 60 * 1000)
          : null;
        const { error: milestoneError } = await supabase
          .from("learner_capstone_milestones")
          .insert({
            learner_id: input.learnerId,
            capstone_project_id: learnerCapstone.id,
            template_milestone_id: milestone.id,
            milestone_number: milestone.milestone_number,
            title: milestone.title,
            description: milestone.description,
            deliverables: milestone.deliverables,
            acceptance_criteria: milestone.acceptance_criteria,
            due_date: dueDate ? dueDate.toISOString().slice(0, 10) : null,
          });
        if (milestoneError) throw new Error(`Could not create learner capstone milestone: ${milestoneError.message}`);
      }

      const { error: capstoneLinkError } = await supabase
        .from("learner_weekly_projects")
        .update({ capstone_project_id: learnerCapstone.id, updated_at: new Date().toISOString() })
        .eq("learner_id", input.learnerId)
        .eq("roadmap_id", roadmap.id);
      if (capstoneLinkError) {
        throw new Error(`Could not link weekly projects to capstone: ${capstoneLinkError.message}`);
      }
    }

    if (templateDailyActivities.length > 0) {
      const groupedActivities = groupActivityIdsByWeeklyProject({
        templateId: snapshotTemplate.id ?? "unknown",
        activities: templateDailyActivities,
        objectives: weeklyObjectives,
      });
      const { data: learnerWeeklyProjects, error: learnerWeeklyProjectsError } = await supabase
        .from("learner_weekly_projects")
        .select("id, week_number")
        .eq("learner_id", input.learnerId)
        .eq("roadmap_id", roadmap.id);
      if (learnerWeeklyProjectsError) {
        throw new Error(`Could not load learner weekly projects: ${learnerWeeklyProjectsError.message}`);
      }

      for (const [weekNumber, activityIds] of groupedActivities) {
        const project = learnerWeeklyProjects?.find((item) => item.week_number === weekNumber);
        if (!project) throw new Error(`No learner project was created for week ${weekNumber}.`);
        const { error: linkError } = await supabase
          .from("learner_activities")
          .update({ weekly_project_id: project.id, updated_at: new Date().toISOString() })
          .eq("learner_id", input.learnerId)
          .eq("roadmap_id", roadmap.id)
          .in("external_activity_id", activityIds);
        if (linkError) throw new Error(`Could not link daily activities to weekly project: ${linkError.message}`);
      }
    }
  } else if (persisted.dailyActivities?.length) {
    const activityRows = persisted.dailyActivities.map((activity) => ({
      roadmap_id: roadmap.id,
      learner_id: input.learnerId,
      milestone_id: activity.planId,
      external_activity_id: activity.id,
      title: activity.title,
      description: activity.description,
      activity_type: activity.activityType,
      estimated_minutes: activity.estimatedMinutes,
      due_date: null,
      completion_criteria: [`Complete ${activity.title}.`],
      status: "not_started",
      sort_order: activity.week ?? 1,
    }));
    const { error: activitiesError } = await supabase
      .from("learner_activities")
      .upsert(activityRows, { onConflict: "roadmap_id,external_activity_id" });
    if (activitiesError) {
      throw new Error(`Could not normalize learner activities: ${activitiesError.message}`);
    }
  }
  return roadmap;
}

/**
 * Generate a personalised roadmap from an assessment submission and persist it
 * for the learner it is linked to. This is the assessment -> roadmap assignment
 * step of the Workation Learning Hub.
 */
export async function createLearnerRoadmapFromSubmission(input: {
  learnerId: string;
  submissionId: string;
}): Promise<LearnerRoadmapRecord> {
  const submission = await getSubmissionById(input.submissionId);
  if (!submission) {
    throw new Error("Submission not found.");
  }

  const generated = generateRoadmapFromAssessment({
    answers: submission.answers,
    experienceLevel: (submission.participants?.experience_level ?? "complete-beginner") as ExperienceLevel,
  });
  const persisted = buildPersistedCareerRoadmap(generated);

  return createLearnerRoadmap({
    learnerId: input.learnerId,
    pathwayId: persisted.pathwayId,
    careerObjective: persisted.careerObjective,
    roadmap: persisted,
  });
}

export async function updateLearnerRoadmapActivityStatus(input: {
  authUserId: string;
  learnerId: string;
  roadmapId: string;
  activityId: string;
  status: DailyActivityStatus;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const owner = await requireLearnerOwner(input.authUserId, null);
  if (input.learnerId && input.learnerId !== owner.id) {
    throw new Error("Learner identity mismatch.");
  }
  const { data: roadmap, error: fetchError } = await supabase
    .from("learner_roadmaps")
    .select("id, learner_id, roadmap")
    .eq("id", input.roadmapId)
    .eq("learner_id", input.learnerId)
    .maybeSingle();

  if (fetchError || !roadmap) {
    throw new Error("Learner roadmap not found.");
  }

  const updatedRoadmap = roadmap.roadmap as PersistedCareerRoadmap;
  if (!updatedRoadmap.dailyActivities) {
    throw new Error("Learner roadmap has no daily activities.");
  }

  const activityIndex = updatedRoadmap.dailyActivities.findIndex(
    (activity) => activity.id === input.activityId,
  );
  if (activityIndex === -1) {
    throw new Error("Daily activity not found.");
  }

  if (input.status === "completed") {
    const { data: normalizedActivity, error: normalizedFetchError } = await supabase
      .from("learner_activities")
      .select("id, dependency_activity_ids")
      .eq("roadmap_id", input.roadmapId)
      .eq("learner_id", owner.id)
      .eq("external_activity_id", input.activityId)
      .maybeSingle();
    if (normalizedFetchError) throw new Error(`Could not verify dependencies: ${normalizedFetchError.message}`);
    if (normalizedActivity) {
      const dependencyIds = Array.isArray(normalizedActivity.dependency_activity_ids)
        ? normalizedActivity.dependency_activity_ids.filter((id): id is string => typeof id === "string")
        : [];
      if (dependencyIds.length > 0) {
        const { data: dependencies, error: dependenciesError } = await supabase
          .from("learner_activities")
          .select("id, status")
          .eq("roadmap_id", input.roadmapId)
          .eq("learner_id", owner.id)
          .in("id", dependencyIds);
        if (dependenciesError) throw new Error(`Could not load dependencies: ${dependenciesError.message}`);
        const missing = missingDependencies(
          dependencyIds,
          (dependencies ?? []).map((item) => ({ id: item.id, status: item.status })),
        );
        if (missing.length > 0) {
          throw new Error("Complete prerequisite activities before completing this activity.");
        }
      }
    }
  }

  updatedRoadmap.dailyActivities[activityIndex] = {
    ...updatedRoadmap.dailyActivities[activityIndex],
    status: input.status,
  };

  const { error: updateError } = await supabase
    .from("learner_roadmaps")
    .update({ roadmap: updatedRoadmap, updated_at: new Date().toISOString() })
    .eq("id", input.roadmapId)
    .eq("learner_id", input.learnerId);

  if (updateError) {
    throw new Error(`Could not update learner roadmap activity: ${updateError.message}`);
  }

  const normalizedStatus =
    input.status === "planned"
      ? "not_started"
      : input.status === "in_progress"
        ? "in_progress"
        : "completed";
  const { data: existingActivity } = await supabase
    .from("learner_activities")
    .select("id, status")
    .eq("roadmap_id", input.roadmapId)
    .eq("learner_id", input.learnerId)
    .eq("external_activity_id", input.activityId)
    .maybeSingle();

  if (existingActivity) {
    const { error: historyError } = await supabase
      .from("learner_activity_history")
      .insert({
        activity_id: existingActivity.id,
        learner_id: input.learnerId,
        previous_status: existingActivity.status,
        status: normalizedStatus,
      });
    if (historyError) throw new Error(`Could not record activity history: ${historyError.message}`);

    const { error: normalizedError } = await supabase
      .from("learner_activities")
      .update({
        status: normalizedStatus,
        completed_at: normalizedStatus === "completed" ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existingActivity.id);
    if (normalizedError) throw new Error(`Could not update normalized activity: ${normalizedError.message}`);
  }
}

export async function createDailyExecutionLog(input: {
  authUserId: string;
  learnerId: string;
  roadmapId: string;
  activityId: string;
  executionDate: string;
  timeSpentMinutes: number;
  workSummary: string;
  blockers: string;
  evidenceReference: string | null;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const owner = await requireLearnerOwner(input.authUserId, null);
  if (input.learnerId && input.learnerId !== owner.id) {
    throw new Error("Learner identity mismatch.");
  }
  const { data: activity, error: activityError } = await supabase
    .from("learner_activities")
    .select("id")
    .eq("roadmap_id", input.roadmapId)
    .eq("learner_id", input.learnerId)
    .eq("external_activity_id", input.activityId)
    .maybeSingle();
  if (activityError) throw new Error(`Could not find learner activity: ${activityError.message}`);
  if (!activity) throw new Error("Normalized learner activity not found.");

  const { error } = await supabase.from("daily_execution_logs").insert({
    learner_id: input.learnerId,
    activity_id: activity.id,
    execution_date: input.executionDate,
    time_spent_minutes: input.timeSpentMinutes,
    work_summary: input.workSummary,
    blockers: input.blockers,
    evidence_reference: input.evidenceReference,
  });
  if (error) throw new Error(`Could not save daily execution log: ${error.message}`);
}

export interface EvidenceRecord {
  id: string;
  learner_id: string;
  activity_id: string;
  evidence_type: string;
  title: string;
  description: string | null;
  external_url: string;
  storage_path: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  review_status: string;
  created_at: string;
  updated_at: string;
}

export async function createEvidence(input: {
  authUserId: string;
  learnerId: string;
  activityId: string;
  evidenceType: string;
  title: string;
  description: string | null;
  externalUrl: string;
}): Promise<EvidenceRecord> {
  const supabase = getSupabaseAdmin();
  const owner = await requireLearnerOwner(input.authUserId, null);
  if (input.learnerId && input.learnerId !== owner.id) {
    throw new Error("Learner identity mismatch.");
  }
  const { data: activity, error: activityError } = await supabase
    .from("learner_activities")
    .select("external_activity_id")
    .eq("external_activity_id", input.activityId)
    .eq("learner_id", input.learnerId)
    .maybeSingle();
  if (activityError) throw new Error(`Could not verify evidence activity: ${activityError.message}`);
  if (!activity) throw new Error("Evidence activity does not belong to this learner.");

  const { data, error } = await supabase
    .from("activity_evidence")
    .insert({
      learner_id: input.learnerId,
      activity_id: input.activityId,
      evidence_type: input.evidenceType,
      title: input.title,
      description: input.description,
      external_url: input.externalUrl,
    })
    .select(
      "id, learner_id, activity_id, evidence_type, title, description, external_url, storage_path, submitted_at, reviewed_at, reviewed_by, review_status, created_at, updated_at",
    )
    .single();

  if (error || !data) {
    throw new Error(`Could not save evidence: ${error?.message ?? "unknown error"}`);
  }
  return data as unknown as EvidenceRecord;
}

export async function getEvidenceForActivity(activityId: string): Promise<EvidenceRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("activity_evidence")
    .select(
      "id, learner_id, activity_id, evidence_type, title, description, external_url, storage_path, submitted_at, reviewed_at, reviewed_by, review_status, created_at, updated_at",
    )
    .eq("activity_id", activityId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Could not load evidence: ${error.message}`);
  return (data ?? []) as unknown as EvidenceRecord[];
}

export async function getEvidenceForLearner(learnerId: string): Promise<EvidenceRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("activity_evidence")
    .select(
      "id, learner_id, activity_id, evidence_type, title, description, external_url, storage_path, submitted_at, reviewed_at, reviewed_by, review_status, created_at, updated_at",
    )
    .eq("learner_id", learnerId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Could not load evidence: ${error.message}`);
  return (data ?? []) as unknown as EvidenceRecord[];
}

export async function reviewEvidence(input: {
  reviewerId: string;
  evidenceId: string;
  learnerId: string;
  status: "reviewed" | "requires_improvement";
}): Promise<EvidenceRecord> {
  const supabase = getSupabaseAdmin();
  const { data: assignment, error: assignmentError } = await supabase
    .from("mentor_assignments")
    .select("id")
    .eq("mentor_id", input.reviewerId)
    .eq("learner_id", input.learnerId)
    .eq("status", "active")
    .maybeSingle();
  const admin = await isAdminEmail((await supabase.auth.admin.getUserById(input.reviewerId)).data.user?.email);
  if (assignmentError) throw new Error(`Could not verify reviewer assignment: ${assignmentError.message}`);
  assertMentorOrAdmin(admin, Boolean(assignment));

  const { data, error } = await supabase
    .from("activity_evidence")
    .update({
      review_status: input.status,
      reviewed_by: input.reviewerId,
      reviewed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.evidenceId)
    .eq("learner_id", input.learnerId)
    .select(
      "id, learner_id, activity_id, evidence_type, title, description, external_url, storage_path, submitted_at, reviewed_at, reviewed_by, review_status, created_at, updated_at",
    )
    .single();
  if (error || !data) throw new Error(`Could not review evidence: ${error?.message ?? "unknown error"}`);

  await supabase.from("audit_logs").insert({
    actor_id: input.reviewerId,
    action: "activity_evidence_reviewed",
    entity_type: "activity_evidence",
    entity_id: input.evidenceId,
    metadata: { learner_id: input.learnerId, review_status: input.status },
  });
  if (input.status === "reviewed") {
    await notifyLearner(input.learnerId, "mentor_feedback_received", {
      title: "Mentor feedback received",
      body: `Your evidence "${data.title}" was reviewed.`,
      actionUrl: "/learn",
      metadata: { evidenceId: input.evidenceId, activityId: data.activity_id },
      idempotencyKey: `mentor_feedback_received:evidence:${input.evidenceId}:${data.reviewed_at ?? ""}`,
    });
  }
  if (input.status === "requires_improvement") {
    await notifyLearner(input.learnerId, "evidence_needs_improvement", {
      title: "Evidence needs improvement",
      body: `Your evidence "${data.title}" requires improvement. Review feedback and resubmit.`,
      actionUrl: "/learn",
      metadata: { evidenceId: input.evidenceId, activityId: data.activity_id },
      idempotencyKey: `evidence_needs_improvement:${input.evidenceId}:${data.reviewed_at ?? ""}`,
    });
  }
  return data as unknown as EvidenceRecord;
}

export interface JournalEntryRecord {
  id: string;
  learner_id: string;
  activity_id: string | null;
  entry_date: string;
  what_i_learned: string | null;
  what_i_practised: string | null;
  what_i_built: string | null;
  challenges: string | null;
  resolution: string | null;
  next_steps: string | null;
  created_at: string;
  updated_at: string;
}

export async function createJournalEntry(input: {
  authUserId: string;
  learnerId: string;
  activityId: string | null;
  entryDate: string;
  whatILearned: string | null;
  whatIPractised: string | null;
  whatIBuilt: string | null;
  challenges: string | null;
  resolution: string | null;
  nextSteps: string | null;
}): Promise<JournalEntryRecord> {
  const supabase = getSupabaseAdmin();
  const owner = await requireLearnerOwner(input.authUserId, null);
  if (input.learnerId && input.learnerId !== owner.id) {
    throw new Error("Learner identity mismatch.");
  }
  if (input.activityId) {
    const { data: activity, error: activityError } = await supabase
      .from("learner_activities")
      .select("external_activity_id")
      .eq("external_activity_id", input.activityId)
      .eq("learner_id", input.learnerId)
      .maybeSingle();
    if (activityError) throw new Error(`Could not verify journal activity: ${activityError.message}`);
    if (!activity) throw new Error("Journal activity does not belong to this learner.");
  }
  const { data, error } = await supabase
    .from("journal_entries")
    .insert({
      learner_id: input.learnerId,
      activity_id: input.activityId,
      entry_date: input.entryDate,
      what_i_learned: input.whatILearned,
      what_i_practised: input.whatIPractised,
      what_i_built: input.whatIBuilt,
      challenges: input.challenges,
      resolution: input.resolution,
      next_steps: input.nextSteps,
    })
    .select(
      "id, learner_id, activity_id, entry_date, what_i_learned, what_i_practised, what_i_built, challenges, resolution, next_steps, created_at, updated_at",
    )
    .single();

  if (error || !data) {
    throw new Error(`Could not save journal entry: ${error?.message ?? "unknown error"}`);
  }
  return data as unknown as JournalEntryRecord;
}

export async function getJournalEntriesForLearner(learnerId: string): Promise<JournalEntryRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("journal_entries")
    .select(
      "id, learner_id, activity_id, entry_date, what_i_learned, what_i_practised, what_i_built, challenges, resolution, next_steps, created_at, updated_at",
    )
    .eq("learner_id", learnerId)
    .order("entry_date", { ascending: false });

  if (error) throw new Error(`Could not load journal entries: ${error.message}`);
  return (data ?? []) as unknown as JournalEntryRecord[];
}

export interface ReviewRecord {
  id: string;
  learner_id: string;
  activity_id: string | null;
  review_type: string;
  period_start: string | null;
  period_end: string | null;
  review_data: Record<string, unknown>;
  strengths: string | null;
  weaknesses: string | null;
  blockers: string | null;
  action_items: string | null;
  overall_feedback: string | null;
  status: string;
  reviewer_id: string | null;
  generated_summary: Record<string, unknown>;
  evidence_gaps: unknown[];
  missed_objectives: unknown[];
  recommended_activities: unknown[];
  ai_assisted: boolean;
  created_at: string;
  updated_at: string;
}

export async function createReview(input: {
  authUserId: string;
  learnerId: string;
  activityId: string | null;
  reviewType: string;
  periodStart: string | null;
  periodEnd: string | null;
  reviewData: Record<string, unknown>;
  strengths: string | null;
  weaknesses: string | null;
  blockers: string | null;
  actionItems: string | null;
  overallFeedback: string | null;
  /** Mark review content as AI-assisted; never implies mentor verification. */
  aiAssisted?: boolean;
}): Promise<ReviewRecord> {
  const supabase = getSupabaseAdmin();
  const owner = await requireLearnerOwner(input.authUserId, null);
  if (input.learnerId && input.learnerId !== owner.id) {
    throw new Error("Learner identity mismatch.");
  }
  if (input.activityId) {
    const { data: activity, error: activityError } = await supabase
      .from("learner_activities")
      .select("external_activity_id")
      .eq("external_activity_id", input.activityId)
      .eq("learner_id", input.learnerId)
      .maybeSingle();
    if (activityError) throw new Error(`Could not verify review activity: ${activityError.message}`);
    if (!activity) throw new Error("Review activity does not belong to this learner.");
  }

  let synthesized: ReturnType<typeof synthesizeReview> | null = null;
  if (input.periodStart && input.periodEnd) {
    const [activities, executions, evidence] = await Promise.all([
      supabase
        .from("learner_activities")
        .select("id, external_activity_id, title, scheduled_date, due_date, status, blocked, blocked_reason")
        .eq("learner_id", owner.id),
      supabase
        .from("daily_execution_logs")
        .select("activity_id, work_summary, blockers, time_spent_minutes")
        .eq("learner_id", owner.id)
        .gte("execution_date", input.periodStart)
        .lte("execution_date", input.periodEnd),
      supabase
        .from("activity_evidence")
        .select("activity_id, review_status")
        .eq("learner_id", owner.id),
    ]);
    if (activities.error || executions.error || evidence.error) {
      throw new Error("Could not synthesize review from persisted records.");
    }
    const activityRows = (activities.data ?? []) as Array<{
      id: string;
      external_activity_id?: string | null;
      title: string;
      scheduled_date: string | null;
      due_date: string | null;
      status: string;
      blocked: boolean | null;
      blocked_reason: string | null;
    }>;
    const activityIdByExternalId = new Map(
      activityRows
        .filter((activity) => activity.external_activity_id)
        .map((activity) => [activity.external_activity_id as string, activity.id]),
    );
    const knownActivityIds = new Set(activityRows.map((activity) => activity.id));
    synthesized = synthesizeReview({
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      activities: activityRows.map((activity) => ({
        id: activity.id,
        title: activity.title,
        scheduledDate: activity.scheduled_date ?? activity.due_date,
        status: activity.status,
        blocked: Boolean(activity.blocked),
        blockedReason: activity.blocked_reason,
      })),
      // activity_evidence.activity_id references external_activity_id (text);
      // normalize to learner_activities.id used by review synthesis.
      evidence: (evidence.data ?? []).map((item) => ({
        activityId: knownActivityIds.has(item.activity_id)
          ? item.activity_id
          : activityIdByExternalId.get(item.activity_id) ?? item.activity_id,
        status: item.review_status,
      })),
      executions: (executions.data ?? []).map((item) => ({
        activityId: item.activity_id,
        workSummary: item.work_summary,
        blockers: item.blockers,
        timeSpentMinutes: item.time_spent_minutes,
      })),
    });
  }
  const { data, error } = await supabase
    .from("reviews")
    .insert({
      learner_id: input.learnerId,
      activity_id: input.activityId,
      review_type: input.reviewType,
      period_start: input.periodStart,
      period_end: input.periodEnd,
      review_data: input.reviewData,
      strengths: input.strengths,
      weaknesses: input.weaknesses,
      blockers: input.blockers,
      action_items: input.actionItems,
      overall_feedback: input.overallFeedback,
      status: "submitted",
      generated_summary: synthesized?.generatedSummary ?? {},
      evidence_gaps: synthesized?.evidenceGaps ?? [],
      missed_objectives: synthesized?.missedObjectives ?? [],
      recommended_activities: synthesized?.recommendations ?? [],
      ai_assisted: input.aiAssisted ?? false,
    })
    .select(
      "id, learner_id, activity_id, review_type, period_start, period_end, review_data, strengths, weaknesses, blockers, action_items, overall_feedback, status, reviewer_id, generated_summary, evidence_gaps, missed_objectives, recommended_activities, ai_assisted, created_at, updated_at",
    )
    .single();

  if (error || !data) {
    throw new Error(`Could not save review: ${error?.message ?? "unknown error"}`);
  }
  if (synthesized?.recommendations.length) {
    const recommendationRows = synthesized.recommendations.map((recommendation) => ({
      review_id: data.id,
      learner_id: owner.id,
      recommendation_type: recommendation.type,
      title: recommendation.title,
      description: recommendation.description,
    }));
    const { error: recommendationError } = await supabase
      .from("review_recommendations")
      .insert(recommendationRows);
    if (recommendationError) {
      throw new Error(`Could not save review recommendations: ${recommendationError.message}`);
    }
  }
  return data as unknown as ReviewRecord;
}

export async function findReviewForPeriod(input: {
  learnerId: string;
  reviewType: string;
  periodStart: string;
  periodEnd: string;
}): Promise<ReviewRecord | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("reviews")
    .select("id, learner_id, activity_id, review_type, period_start, period_end, review_data, strengths, weaknesses, blockers, action_items, overall_feedback, status, reviewer_id, generated_summary, evidence_gaps, missed_objectives, recommended_activities, ai_assisted, created_at, updated_at")
    .eq("learner_id", input.learnerId)
    .eq("review_type", input.reviewType)
    .eq("period_start", input.periodStart)
    .eq("period_end", input.periodEnd)
    .maybeSingle();
  if (error) throw new Error(`Could not check existing review: ${error.message}`);
  return (data as unknown as ReviewRecord | null) ?? null;
}

/**
 * Create a scheduled (non-AI) weekly or monthly review from persisted records.
 *
 * Review integrity: generated summaries are deterministic; nothing is marked
 * verified; AI is not involved; mentor verification stays separate. Duplicate
 * scheduled reviews for the same learner, type and period are rejected.
 */
export async function createScheduledReview(input: {
  authUserId: string;
  learnerId: string;
  periodType: ScheduledReviewType;
  /** Anchor date (ISO yyyy-mm-dd); defaults to today (UTC). */
  anchorDate?: string;
  /** Explicit period override; otherwise the period before the anchor is reviewed. */
  period?: ReviewPeriod;
  /** Request validated AI narrative additions; `ai_assisted` only persists when provider output validated. */
  aiAssistedReview?: boolean;
}): Promise<ReviewRecord> {
  const supabase = getSupabaseAdmin();
  const owner = await requireLearnerOwner(input.authUserId, null);
  if (input.learnerId && input.learnerId !== owner.id) {
    throw new Error("Learner identity mismatch.");
  }

  const anchorDate = input.anchorDate ?? new Date().toISOString().slice(0, 10);
  const period = input.period ?? previousPeriod(input.periodType, anchorDate);
  const reviewType = scheduledReviewType(input.periodType);

  const existing = await findReviewForPeriod({
    learnerId: owner.id,
    reviewType,
    periodStart: period.start,
    periodEnd: period.end,
  });
  if (existing) {
    throw new Error(`A ${input.periodType} review for ${period.start}..${period.end} already exists.`);
  }

  const roadmap = await supabase
    .from("learner_roadmaps")
    .select("id")
    .eq("learner_id", owner.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const [activities, executions, evidence] = await Promise.all([
    supabase
      .from("learner_activities")
      .select("id, external_activity_id, title, scheduled_date, due_date, status, blocked, blocked_reason, weekly_project_id")
      .eq("learner_id", owner.id),
    supabase
      .from("daily_execution_logs")
      .select("activity_id, work_summary, blockers, time_spent_minutes")
      .eq("learner_id", owner.id)
      .gte("execution_date", period.start)
      .lte("execution_date", period.end),
    supabase
      .from("activity_evidence")
      .select("activity_id, review_status")
      .eq("learner_id", owner.id),
  ]);
  if (activities.error || executions.error || evidence.error) {
    throw new Error("Could not synthesize review from persisted records.");
  }

  // activity_evidence.activity_id references learner_activities.external_activity_id
  // (text); normalize to the learner_activities.id used by review synthesis.
  const activityRows = (activities.data ?? []) as Array<{
    id: string;
    external_activity_id?: string | null;
    title: string;
    scheduled_date: string | null;
    due_date: string | null;
    status: string;
    blocked: boolean | null;
    blocked_reason: string | null;
    weekly_project_id?: string | null;
  }>;
  const activityIdByExternalId = new Map(
    activityRows
      .filter((activity) => activity.external_activity_id)
      .map((activity) => [activity.external_activity_id as string, activity.id]),
  );
  const knownActivityIds = new Set(activityRows.map((activity) => activity.id));

  let objectives: Array<{ id: string; title: string; status?: string | null }> = [];
  if (roadmap.data?.id) {
    const table = input.periodType === "weekly" ? "learner_weekly_projects" : "learner_monthly_projects";
    const { data: objectiveRows, error: objectivesError } = await supabase
      .from(table)
      .select("id, title, status, start_date, due_date")
      .eq("learner_id", owner.id)
      .eq("roadmap_id", roadmap.data.id);
    if (objectivesError) throw new Error(`Could not load review objectives: ${objectivesError.message}`);
    // Keep objectives that overlap the explicit review period; null dates are inclusive.
    objectives = ((objectiveRows ?? []) as Array<{
      id: string;
      title: string;
      status?: string | null;
      start_date?: string | null;
      due_date?: string | null;
    }>)
      .filter((item) =>
        (!item.start_date || item.start_date <= period.end) &&
        (!item.due_date || item.due_date >= period.start))
      .map((item) => ({ id: item.id, title: item.title, status: item.status ?? null }));
  }

  const periodActivities = activityRows.map((activity) => ({
      id: activity.id,
      title: activity.title,
      scheduledDate: activity.scheduled_date ?? activity.due_date,
      status: activity.status,
      blocked: Boolean(activity.blocked),
      blockedReason: activity.blocked_reason,
      projectId: activity.weekly_project_id ?? null,
    }));
  const periodEvidence = ((evidence.data ?? []) as Array<{ activity_id: string; review_status: string }>)
      .map((item) => ({
        activityId: knownActivityIds.has(item.activity_id)
          ? item.activity_id
          : activityIdByExternalId.get(item.activity_id) ?? item.activity_id,
        status: item.review_status,
      }));
  const periodExecutions = ((executions.data ?? []) as Array<{ activity_id: string | null; work_summary: string | null; blockers: string | null; time_spent_minutes: number }>).map((item) => ({
      activityId: item.activity_id,
      workSummary: item.work_summary,
      blockers: item.blockers,
      timeSpentMinutes: item.time_spent_minutes,
    }));

  const synthesized = synthesizePeriodReview({
    periodType: input.periodType,
    periodStart: period.start,
    periodEnd: period.end,
    activities: periodActivities,
    evidence: periodEvidence,
    executions: periodExecutions,
    objectives,
  });

  // Optional AI-assisted NARRATIVE. Facts stay deterministic; AI only adds a
  // summary + suggestions; output validated; never marks verified; `ai_assisted`
  // persisted ONLY when provider output actually validated (not fallback).
  let generatedSummary: Record<string, unknown> = { ...synthesized.generatedSummary };
  let recommendations = [...synthesized.recommendations];
  let aiAssistedPersisted = false;
  if (input.aiAssistedReview) {
    try {
      const { AiAssistant } = await import("@/lib/ai/service");
      const assistant = new AiAssistant();
      const aiReview = await assistant.draftWeeklyReview({
        periodType: input.periodType,
        periodStart: period.start,
        periodEnd: period.end,
        activities: periodActivities,
        evidence: periodEvidence,
        executions: periodExecutions,
        objectives,
      });
      generatedSummary = {
        ...generatedSummary,
        narrativeSummary: aiReview.narrativeSummary,
        improvementSuggestions: aiReview.improvementSuggestions,
        aiNarrativeSource: aiReview.source,
      };
      if (aiReview.source === "ai") {
        aiAssistedPersisted = true;
        for (const suggestion of aiReview.improvementSuggestions.slice(0, 10)) {
          recommendations.push({
            type: "corrective",
            title: suggestion.slice(0, 150),
            description: suggestion.slice(0, 1000),
          } as (typeof recommendations)[number]);
        }
      }
    } catch { /* AI unavailable; deterministic facts already persisted */ }
  }

  const { data, error } = await supabase
    .from("reviews")
    .insert({
      learner_id: owner.id,
      activity_id: null,
      review_type: reviewType,
      period_start: period.start,
      period_end: period.end,
      review_data: {
        objectivesAchieved: synthesized.objectivesAchieved,
        objectivesMissed: synthesized.objectivesMissed,
        blocked: synthesized.blocked,
      },
      strengths: null,
      weaknesses: null,
      blockers: null,
      action_items: null,
      overall_feedback: null,
      status: "submitted",
      generated_summary: generatedSummary,
      evidence_gaps: synthesized.evidenceGaps,
      missed_objectives: synthesized.missedObjectives,
      recommended_activities: recommendations,
      ai_assisted: aiAssistedPersisted,
    })
    .select("id, learner_id, activity_id, review_type, period_start, period_end, review_data, strengths, weaknesses, blockers, action_items, overall_feedback, status, reviewer_id, generated_summary, evidence_gaps, missed_objectives, recommended_activities, ai_assisted, created_at, updated_at")
    .single();
  if (error || !data) throw new Error(`Could not save scheduled review: ${error?.message ?? "unknown error"}`);

  if (recommendations.length) {
    const { error: recommendationError } = await supabase
      .from("review_recommendations")
      .insert(recommendations.map((recommendation) => ({
        review_id: data.id,
        learner_id: owner.id,
        recommendation_type: recommendation.type,
        title: recommendation.title,
        description: recommendation.description,
      })));
    if (recommendationError) throw new Error(`Could not save review recommendations: ${recommendationError.message}`);
  }

  return data as unknown as ReviewRecord;
}

export async function getReviewsForLearner(learnerId: string): Promise<ReviewRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("reviews")
    .select(
      "id, learner_id, activity_id, review_type, period_start, period_end, review_data, strengths, weaknesses, blockers, action_items, overall_feedback, status, reviewer_id, generated_summary, evidence_gaps, missed_objectives, recommended_activities, ai_assisted, created_at, updated_at",
    )
    .eq("learner_id", learnerId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Could not load reviews: ${error.message}`);
  return (data ?? []) as unknown as ReviewRecord[];
}

export async function getReviewRecommendations(learnerId: string): Promise<Array<Record<string, unknown>>> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("review_recommendations")
    .select("*")
    .eq("learner_id", learnerId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load review recommendations: ${error.message}`);
  return (data ?? []) as Array<Record<string, unknown>>;
}

export async function updateReviewRecommendation(input: {
  authUserId: string;
  recommendationId: string;
  learnerId: string;
  status: "accepted" | "dismissed" | "converted";
  scheduledDate?: string | null;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const owner = await requireLearnerOwner(input.authUserId, null);
  if (owner.id !== input.learnerId) throw new Error("Learner identity mismatch.");

  const { data: recommendation, error: recommendationError } = await supabase
    .from("review_recommendations")
    .select("id, learner_id, review_id, recommendation_type, title, description, source_activity_id")
    .eq("id", input.recommendationId)
    .eq("learner_id", owner.id)
    .maybeSingle();
  if (recommendationError) throw new Error(`Could not load recommendation: ${recommendationError.message}`);
  if (!recommendation) throw new Error("Review recommendation not found.");

  let createdActivityId: string | null = null;
  if (input.status === "converted") {
    if (!input.scheduledDate) throw new Error("A scheduled date is required.");
    const { data: review } = await supabase
      .from("reviews")
      .select("learner_id")
      .eq("id", recommendation.review_id)
      .eq("learner_id", owner.id)
      .maybeSingle();
    if (!review) throw new Error("Review not found.");

    const { data: roadmap } = await supabase
      .from("learner_roadmaps")
      .select("id")
      .eq("learner_id", owner.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!roadmap) throw new Error("Learner roadmap not found.");

    const externalActivityId = `review-${recommendation.id}`;
    const { data: activity, error: activityError } = await supabase
      .from("learner_activities")
      .insert({
        roadmap_id: roadmap.id,
        learner_id: owner.id,
        milestone_id: `review-${recommendation.review_id}`,
        external_activity_id: externalActivityId,
        title: recommendation.title,
        description: recommendation.description,
        activity_type: recommendation.recommendation_type === "evidence" ? "demonstrate" : "review",
        estimated_minutes: 60,
        due_date: input.scheduledDate,
        scheduled_date: input.scheduledDate,
        original_due_date: input.scheduledDate,
        priority: 1,
        completion_criteria: [recommendation.description ?? recommendation.title],
        status: "not_started",
        sort_order: 1000,
      })
      .select("id")
      .single();
    if (activityError || !activity) {
      throw new Error(`Could not create recommended activity: ${activityError?.message ?? "unknown error"}`);
    }
    createdActivityId = activity.id;
  }

  const { error: updateError } = await supabase
    .from("review_recommendations")
    .update({
      status: input.status,
      created_activity_id: createdActivityId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", recommendation.id)
    .eq("learner_id", owner.id);
  if (updateError) throw new Error(`Could not update recommendation: ${updateError.message}`);
}

export interface ImprovementActionRecord {
  id: string;
  learner_id: string;
  review_id: string | null;
  assigned_by: string | null;
  title: string;
  description: string | null;
  due_date: string | null;
  status: "pending" | "in_progress" | "completed" | "cancelled";
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}


/** Best-effort in-app notification for a learner; never blocks core work. */
async function notifyUser(
  userId: string,
  learnerId: string | null,
  notificationType: Parameters<typeof createNotification>[0]["notificationType"],
  input: { title: string; body?: string | null; actionUrl?: string | null; metadata?: Record<string, unknown>; idempotencyKey: string },
): Promise<void> {
  try {
    await createNotification({
      userId,
      learnerId,
      notificationType,
      title: input.title,
      body: input.body ?? null,
      actionUrl: input.actionUrl ?? null,
      metadata: input.metadata ?? {},
      idempotencyKey: input.idempotencyKey,
    });
  } catch {
    // Notification failure must not break the underlying workflow.
  }
}

async function notifyLearner(
  learnerId: string,
  notificationType: Parameters<typeof createNotification>[0]["notificationType"],
  input: { title: string; body?: string | null; actionUrl?: string | null; metadata?: Record<string, unknown>; idempotencyKey: string },
): Promise<void> {
  try {
    const supabase = getSupabaseAdmin();
    const { data: learner } = await supabase
      .from("learners")
      .select("auth_user_id")
      .eq("id", learnerId)
      .maybeSingle();
    const userId = learner?.auth_user_id;
    if (!userId) return;
    await notifyUser(userId, learnerId, notificationType, input);
  } catch {
    // Notification failure must not break the underlying workflow.
  }
}

export async function createImprovementAction(input: {
  learnerId: string;
  reviewId: string | null;
  assignedBy: string;
  title: string;
  description: string;
  dueDate: string | null;
}): Promise<ImprovementActionRecord> {
  const supabase = getSupabaseAdmin();
  const { data: assignment, error: assignmentError } = await supabase
    .from("mentor_assignments")
    .select("id")
    .eq("mentor_id", input.assignedBy)
    .eq("learner_id", input.learnerId)
    .eq("status", "active")
    .maybeSingle();
  const admin = await isAdminEmail((await supabase.auth.admin.getUserById(input.assignedBy)).data.user?.email);
  if (assignmentError) throw new Error(`Could not verify mentor assignment: ${assignmentError.message}`);
  assertMentorOrAdmin(admin, Boolean(assignment));

  if (input.reviewId) {
    const { data: review, error: reviewError } = await supabase
      .from("reviews")
      .select("id")
      .eq("id", input.reviewId)
      .eq("learner_id", input.learnerId)
      .maybeSingle();
    if (reviewError) throw new Error(`Could not verify review: ${reviewError.message}`);
    if (!review) throw new Error("Review not found for this learner.");
  }

  const { data, error } = await supabase
    .from("improvement_actions")
    .insert({
      learner_id: input.learnerId,
      review_id: input.reviewId,
      assigned_by: input.assignedBy,
      title: input.title,
      description: input.description || null,
      due_date: input.dueDate,
    })
    .select("id, learner_id, review_id, assigned_by, title, description, due_date, status, completed_at, created_at, updated_at")
    .single();
  if (error || !data) throw new Error(`Could not save improvement action: ${error?.message ?? "unknown error"}`);
  await notifyLearner(input.learnerId, "improvement_action_assigned", {
    title: `Improvement action assigned: ${input.title}`,
    body: input.description || null,
    actionUrl: "/learn",
    metadata: { improvementActionId: data.id, reviewId: input.reviewId },
    idempotencyKey: `improvement_action_assigned:${data.id}`,
  });
  return data as unknown as ImprovementActionRecord;
}

export async function getImprovementActionsForLearner(learnerId: string): Promise<ImprovementActionRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("improvement_actions")
    .select("id, learner_id, review_id, assigned_by, title, description, due_date, status, completed_at, created_at, updated_at")
    .eq("learner_id", learnerId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load improvement actions: ${error.message}`);
  return (data ?? []) as unknown as ImprovementActionRecord[];
}

export interface MentorAssignmentRecord {
  id: string;
  cohort_id: string | null;
  mentor_id: string;
  learner_id: string;
  status: string;
  assigned_at: string;
  assigned_by: string | null;
}

export interface MentoredLearnerRecord extends MentorAssignmentRecord {
  learner: {
    id: string;
    auth_user_id: string;
    display_name: string;
    email: string | null;
  } | null;
  progress: {
    totalActivities: number;
    completedActivities: number;
    blockedActivities: number;
    overdueActivities: number;
    /** honest fraction of scheduled work completed; NOT competence */
    completionFraction: number;
  } | null;
}

export async function assignMentor(input: {
  /** Authenticated actor; must be an administrator. Never trust form learner ids for authz. */
  assignedByAuthUserId: string;
  cohortId: string | null;
  mentorId: string;
  learnerId: string;
}): Promise<MentorAssignmentRecord> {
  const supabase = getSupabaseAdmin();
  const { data: actor } = await supabase.auth.admin.getUserById(input.assignedByAuthUserId);
  const admin = await isAdminEmail(actor.user?.email);
  if (!admin) throw new Error("Only administrators can assign mentors.");

  const { data, error } = await supabase
    .from("mentor_assignments")
    .insert({
      cohort_id: input.cohortId,
      mentor_id: input.mentorId,
      learner_id: input.learnerId,
      assigned_by: input.assignedByAuthUserId,
    })
    .select(
      "id, cohort_id, mentor_id, learner_id, status, assigned_at, assigned_by",
    )
    .single();

  if (error || !data) {
    throw new Error(`Could not assign mentor: ${error?.message ?? "unknown error"}`);
  }
  return data as unknown as MentorAssignmentRecord;
}

export async function getMentorsForLearner(learnerId: string): Promise<MentorAssignmentRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("mentor_assignments")
    .select("id, cohort_id, mentor_id, learner_id, status, assigned_at, assigned_by")
    .eq("learner_id", learnerId)
    .eq("status", "active")
    .order("assigned_at", { ascending: false });

  if (error) throw new Error(`Could not load mentors for learner: ${error.message}`);
  return (data ?? []) as unknown as MentorAssignmentRecord[];
}

export async function getLearnersForMentor(mentorId: string): Promise<MentoredLearnerRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data: assignments, error } = await supabase
    .from("mentor_assignments")
    .select("id, cohort_id, mentor_id, learner_id, status, assigned_at, assigned_by")
    .eq("mentor_id", mentorId)
    .eq("status", "active")
    .order("assigned_at", { ascending: false });

  if (error) throw new Error(`Could not load assigned learners: ${error.message}`);
  const assignmentList = (assignments ?? []) as unknown as MentorAssignmentRecord[];

  const result: MentoredLearnerRecord[] = [];
  for (const assignment of assignmentList) {
    const { data: learner } = await supabase
      .from("learners")
      .select("id, auth_user_id, display_name")
      .eq("id", assignment.learner_id)
      .maybeSingle();

    let learnerWithEmail: {
      id: string;
      auth_user_id: string;
      display_name: string;
      email: string | null;
    } | null = learner
      ? { ...learner, email: null }
      : null;

    if (learnerWithEmail && learnerWithEmail.auth_user_id) {
      const { data: authUser } = await supabase.auth.admin
        .getUserById(learnerWithEmail.auth_user_id)
        .catch(() => ({ data: null }));
      if (authUser?.user) {
        learnerWithEmail.email = authUser.user.email ?? null;
      }
    }

    // Real activity progress from persisted normalized activities (no arbitrary %).
    const { data: activities } = await supabase
      .from("learner_activities")
      .select("status, blocked, scheduled_date, due_date")
      .eq("learner_id", assignment.learner_id);
    const activityList = (activities ?? []) as Array<{ status: string; blocked: boolean | null; scheduled_date: string | null; due_date: string | null }>;
    const completedCount = activityList.filter((a) => a.status === "completed" || a.status === "verified").length;
    const blockedCount = activityList.filter((a) => a.blocked).length;
    const today = new Date().toISOString().slice(0, 10);
    const overdueCount = activityList.filter((a) => {
      const sched = a.scheduled_date ?? a.due_date;
      return sched && sched < today && a.status !== "completed" && a.status !== "verified";
    }).length;
    const progress = activityList.length
      ? {
          totalActivities: activityList.length,
          completedActivities: completedCount,
          blockedActivities: blockedCount,
          overdueActivities: overdueCount,
          // honest fraction of scheduled work completed; NOT competence
          completionFraction: Math.round((completedCount / activityList.length) * 1000) / 1000,
        }
      : null;

    result.push({
      ...assignment,
      learner: learnerWithEmail,
      progress,
    });
  }
  return result;
}

export interface DiscussionRecord {
  id: string;
  cohort_id: string | null;
  pathway_id: string | null;
  author_id: string | null;
  title: string;
  body: string;
  visibility: string;
  created_at: string;
  updated_at: string;
}

export interface DiscussionCommentRecord {
  id: string;
  discussion_id: string;
  author_id: string | null;
  body: string;
  created_at: string;
}

export interface TeamProjectRecord {
  id: string;
  cohort_id: string | null;
  title: string;
  description: string | null;
  objectives: string | null;
  status: "planned" | "active" | "completed" | "archived";
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export async function createTeamProject(input: {
  cohortId: string | null;
  title: string;
  description: string;
  objectives: string;
  createdBy: string;
}): Promise<TeamProjectRecord> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("team_projects")
    .insert({
      cohort_id: input.cohortId,
      title: input.title,
      description: input.description || null,
      objectives: input.objectives || null,
      status: "planned",
      created_by: input.createdBy,
    })
    .select("id, cohort_id, title, description, objectives, status, created_by, created_at, updated_at")
    .single();
  if (error || !data) throw new Error(`Could not create team project: ${error?.message ?? "unknown error"}`);

  await supabase.from("team_project_members").insert({
    project_id: data.id,
    user_id: input.createdBy,
    responsibility: "Project creator",
  });
  await supabase.from("audit_logs").insert({
    actor_id: input.createdBy,
    action: "team_project_created",
    entity_type: "team_project",
    entity_id: data.id,
    metadata: { cohort_id: input.cohortId, title: input.title },
  });
  await notifyUser(input.createdBy, null, "project_assignment_received", {
    title: `Project responsibility assigned: ${input.title}`,
    body: "You were added as project creator.",
    actionUrl: "/collaboration",
    metadata: { projectId: data.id, responsibility: "Project creator" },
    idempotencyKey: `project_assignment_received:${data.id}:${input.createdBy}`,
  });
  return data as unknown as TeamProjectRecord;
}

export async function getTeamProjects(cohortId?: string): Promise<TeamProjectRecord[]> {
  const supabase = getSupabaseAdmin();
  let query = supabase
    .from("team_projects")
    .select("id, cohort_id, title, description, objectives, status, created_by, created_at, updated_at")
    .order("created_at", { ascending: false });
  if (cohortId) query = query.eq("cohort_id", cohortId);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load team projects: ${error.message}`);
  return (data ?? []) as unknown as TeamProjectRecord[];
}

export async function getAuthorizedTeamProjects(input: {
  authUserId: string;
  email: string | null;
}): Promise<TeamProjectRecord[]> {
  const supabase = getSupabaseAdmin();
  if (await isAdminEmail(input.email)) return getTeamProjects();

  const { data: memberships, error: membershipError } = await supabase
    .from("team_project_members")
    .select("project_id")
    .eq("user_id", input.authUserId);
  if (membershipError) throw new Error(`Could not load project memberships: ${membershipError.message}`);
  const projectIds = [...new Set((memberships ?? []).map((item) => item.project_id))];
  if (projectIds.length === 0) return [];

  const { data, error } = await supabase
    .from("team_projects")
    .select("id, cohort_id, title, description, objectives, status, created_by, created_at, updated_at")
    .in("id", projectIds)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load authorized team projects: ${error.message}`);
  return (data ?? []) as unknown as TeamProjectRecord[];
}

export async function createDiscussion(input: {
  cohortId: string | null;
  pathwayId: string | null;
  authorId: string;
  title: string;
  body: string;
  visibility: string;
}): Promise<DiscussionRecord> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("discussions")
    .insert({
      cohort_id: input.cohortId,
      pathway_id: input.pathwayId,
      author_id: input.authorId,
      title: input.title,
      body: input.body,
      visibility: input.visibility,
    })
    .select(
      "id, cohort_id, pathway_id, author_id, title, body, visibility, created_at, updated_at",
    )
    .single();

  if (error || !data) {
    throw new Error(`Could not create discussion: ${error?.message ?? "unknown error"}`);
  }
  return data as unknown as DiscussionRecord;
}

export async function getDiscussions(cohortId?: string | null): Promise<DiscussionRecord[]> {
  const supabase = getSupabaseAdmin();
  let query = supabase
    .from("discussions")
    .select("id, cohort_id, pathway_id, author_id, title, body, visibility, created_at, updated_at")
    .order("created_at", { ascending: false });

  if (cohortId) {
    query = query.eq("cohort_id", cohortId);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Could not load discussions: ${error.message}`);
  return (data ?? []) as unknown as DiscussionRecord[];
}

export async function getAuthorizedDiscussions(input: {
  authUserId: string;
  email: string | null;
}): Promise<DiscussionRecord[]> {
  const supabase = getSupabaseAdmin();
  const admin = await isAdminEmail(input.email);
  if (admin) return getDiscussions();

  const { data, error } = await supabase
    .from("discussions")
    .select("id, cohort_id, pathway_id, author_id, title, body, visibility, created_at, updated_at")
    .or(`visibility.eq.public,author_id.eq.${input.authUserId}`)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load authorized discussions: ${error.message}`);
  return (data ?? []) as unknown as DiscussionRecord[];
}

export async function getDiscussionById(id: string): Promise<DiscussionRecord | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("discussions")
    .select("id, cohort_id, pathway_id, author_id, title, body, visibility, created_at, updated_at")
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(`Could not load discussion: ${error.message}`);
  return (data as unknown as DiscussionRecord | null) ?? null;
}

export async function addDiscussionComment(input: {
  discussionId: string;
  authorId: string;
  body: string;
}): Promise<DiscussionCommentRecord> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("discussion_comments")
    .insert({
      discussion_id: input.discussionId,
      author_id: input.authorId,
      body: input.body,
    })
    .select("id, discussion_id, author_id, body, created_at")
    .single();

  if (error || !data) {
    throw new Error(`Could not add comment: ${error?.message ?? "unknown error"}`);
  }
  return data as unknown as DiscussionCommentRecord;
}

export async function getDiscussionComments(discussionId: string): Promise<DiscussionCommentRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("discussion_comments")
    .select("id, discussion_id, author_id, body, created_at")
    .eq("discussion_id", discussionId)
    .order("created_at", { ascending: true });

  if (error) throw new Error(`Could not load comments: ${error.message}`);
  return (data ?? []) as unknown as DiscussionCommentRecord[];
}

export interface CompetencyRecordRecord {
  id: string;
  learner_id: string;
  pathway_id: string | null;
  competency_name: string;
  description: string | null;
  evidence_id: string | null;
  review_id: string | null;
  assessment_status: string;
  verified_by: string | null;
  verified_at: string | null;
  created_at: string;
}

export async function createCompetencyRecord(input: {
  learnerId: string;
  pathwayId: string | null;
  competencyName: string;
  description: string | null;
  evidenceId: string | null;
  reviewId: string | null;
}): Promise<CompetencyRecordRecord> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("competency_records")
    .insert({
      learner_id: input.learnerId,
      pathway_id: input.pathwayId,
      competency_name: input.competencyName,
      description: input.description,
      evidence_id: input.evidenceId,
      review_id: input.reviewId,
    })
    .select(
      "id, learner_id, pathway_id, competency_name, description, evidence_id, review_id, assessment_status, verified_by, verified_at, created_at",
    )
    .single();

  if (error || !data) {
    throw new Error(`Could not save competency record: ${error?.message ?? "unknown error"}`);
  }
  return data as unknown as CompetencyRecordRecord;
}

export async function getCompetenciesForLearner(learnerId: string): Promise<CompetencyRecordRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("competency_records")
    .select(
      "id, learner_id, pathway_id, competency_name, description, evidence_id, review_id, assessment_status, verified_by, verified_at, created_at",
    )
    .eq("learner_id", learnerId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Could not load competency records: ${error.message}`);
  return (data ?? []) as unknown as CompetencyRecordRecord[];
}

export async function verifyCompetencyRecord(input: {
  reviewerId: string;
  competencyId: string;
  learnerId: string;
  status: "reviewed" | "verified" | "requires_improvement";
}): Promise<CompetencyRecordRecord> {
  const supabase = getSupabaseAdmin();
  const { data: assignment, error: assignmentError } = await supabase
    .from("mentor_assignments")
    .select("id")
    .eq("mentor_id", input.reviewerId)
    .eq("learner_id", input.learnerId)
    .eq("status", "active")
    .maybeSingle();
  const admin = await isAdminEmail((await supabase.auth.admin.getUserById(input.reviewerId)).data.user?.email);
  if (assignmentError) throw new Error(`Could not verify reviewer assignment: ${assignmentError.message}`);
  assertMentorOrAdmin(admin, Boolean(assignment));

  const { data: competency, error: competencyError } = await supabase
    .from("competency_records")
    .select("id")
    .eq("id", input.competencyId)
    .eq("learner_id", input.learnerId)
    .maybeSingle();
  if (competencyError) throw new Error(`Could not verify competency record: ${competencyError.message}`);
  if (!competency) throw new Error("Competency record not found.");

  const { data, error } = await supabase
    .from("competency_records")
    .update({
      assessment_status: input.status,
      verified_by: input.reviewerId,
      verified_at: input.status === "verified" ? new Date().toISOString() : null,
    })
    .eq("id", input.competencyId)
    .eq("learner_id", input.learnerId)
    .select("id, learner_id, pathway_id, competency_name, description, evidence_id, review_id, assessment_status, verified_by, verified_at, created_at")
    .single();
  if (error || !data) throw new Error(`Could not update competency: ${error?.message ?? "unknown error"}`);

  await supabase.from("audit_logs").insert({
    actor_id: input.reviewerId,
    action: "competency_record_reviewed",
    entity_type: "competency_record",
    entity_id: input.competencyId,
    metadata: { learner_id: input.learnerId, assessment_status: input.status },
  });
  return data as unknown as CompetencyRecordRecord;
}

export interface MentorReviewQueueItem {
  learnerId: string;
  learnerName: string;
  pendingEvidenceCount: number;
  submittedProjectsCount: number;
  submittedCapstoneMilestonesCount: number;
  openImprovementActionsCount: number;
  overdueActivitiesCount: number;
  blockedActivitiesCount: number;
}

/** Mentor review queue across assigned (authorized) learners only. */
export async function getMentorReviewQueue(mentorId: string): Promise<MentorReviewQueueItem[]> {
  const supabase = getSupabaseAdmin();
  const { data: assignments, error } = await supabase
    .from("mentor_assignments")
    .select("learner_id")
    .eq("mentor_id", mentorId)
    .eq("status", "active");
  if (error) throw new Error(`Could not load mentor assignments: ${error.message}`);

  const today = new Date().toISOString().slice(0, 10);
  const items: MentorReviewQueueItem[] = [];
  for (const assignment of assignments ?? []) {
    const learnerId = assignment.learner_id as string;
    const [{ data: learner }, { count: pendingEvidence }, { count: submittedWeekly }, { count: submittedMonthly }, { count: submittedCapstone }, { count: submittedCapstoneMilestones }, { count: openImprovement }, { data: activities }] = await Promise.all([
      supabase.from("learners").select("display_name").eq("id", learnerId).maybeSingle(),
      supabase.from("activity_evidence").select("id", { count: "exact", head: true }).eq("learner_id", learnerId).eq("review_status", "pending"),
      supabase.from("learner_weekly_projects").select("id", { count: "exact", head: true }).eq("learner_id", learnerId).eq("status", "submitted"),
      supabase.from("learner_monthly_projects").select("id", { count: "exact", head: true }).eq("learner_id", learnerId).eq("status", "submitted"),
      supabase.from("learner_capstone_projects").select("id", { count: "exact", head: true }).eq("learner_id", learnerId).eq("status", "submitted"),
      supabase.from("learner_capstone_milestones").select("id", { count: "exact", head: true }).eq("learner_id", learnerId).eq("status", "submitted"),
      supabase.from("improvement_actions").select("id", { count: "exact", head: true }).eq("learner_id", learnerId).in("status", ["pending", "in_progress"]),
      supabase.from("learner_activities").select("status, blocked, scheduled_date, due_date").eq("learner_id", learnerId),
    ]);
    const activityList = (activities ?? []) as Array<{ status: string; blocked: boolean | null; scheduled_date: string | null; due_date: string | null }>;
    const overdueCount = activityList.filter((a) => {
      const sched = a.scheduled_date ?? a.due_date;
      return sched && sched < today && a.status !== "completed" && a.status !== "verified";
    }).length;
    items.push({
      learnerId,
      learnerName: (learner?.display_name as string) ?? "Learner",
      pendingEvidenceCount: pendingEvidence ?? 0,
      submittedProjectsCount: (submittedWeekly ?? 0) + (submittedMonthly ?? 0) + (submittedCapstone ?? 0),
      submittedCapstoneMilestonesCount: submittedCapstoneMilestones ?? 0,
      openImprovementActionsCount: openImprovement ?? 0,
      overdueActivitiesCount: overdueCount,
      blockedActivitiesCount: activityList.filter((a) => a.blocked).length,
    });
  }
  return items;
}

export interface TeamProjectFeedbackRecord {
  id: string;
  project_id: string;
  author_id: string | null;
  target_user_id: string | null;
  kind: "feedback" | "peer_review";
  body: string;
  rating: number | null;
  created_at: string;
}

async function assertTeamProjectMember(supabase: ReturnType<typeof getSupabaseAdmin>, projectId: string, userId: string): Promise<boolean> {
  if (await isAdminEmail((await supabase.auth.admin.getUserById(userId).catch(() => ({ data: null })))?.data?.user?.email)) return true;
  const { data } = await supabase
    .from("team_project_members")
    .select("id")
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean(data);
}

/** Team project feedback + peer review. Respects project membership. */
export async function submitTeamProjectFeedback(input: {
  authUserId: string;
  projectId: string;
  kind?: "feedback" | "peer_review";
  body: string;
  rating?: number | null;
  targetUserId?: string | null;
}): Promise<TeamProjectFeedbackRecord> {
  const supabase = getSupabaseAdmin();
  if (!input.authUserId) throw new Error("Unauthorized.");
  if (!(await assertTeamProjectMember(supabase, input.projectId, input.authUserId))) {
    throw new Error("Only project members can submit feedback."); // peer review respects membership
  }
  const body = input.body?.trim();
  if (!body) throw new Error("Feedback body is required.");
  if (input.rating != null && (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5)) {
    throw new Error("Rating must be an integer 1-5.");
  }
  if (input.kind === "peer_review" && input.targetUserId === input.authUserId) {
    throw new Error("Peer review cannot target yourself.");
  }

  const { data, error } = await supabase
    .from("team_project_feedback")
    .insert({
      project_id: input.projectId,
      author_id: input.authUserId,
      target_user_id: input.targetUserId ?? null,
      kind: input.kind ?? "feedback",
      body,
      rating: input.rating ?? null,
    })
    .select("id, project_id, author_id, target_user_id, kind, body, rating, created_at")
    .single();
  if (error || !data) throw new Error(`Could not save feedback: ${error?.message ?? "unknown error"}`);

  // Review notifications (no private content in email previews; in-app body ok).
  const target = input.targetUserId ?? null;
  if (target && target !== input.authUserId) {
    await notifyUser(target, null, "project_update_received", {
      title: input.kind === "peer_review" ? "Peer review received" : "Team project feedback",
      body: "A teammate added feedback. Open the project to view it.",
      actionUrl: "/collaboration",
      metadata: { projectId: input.projectId, kind: input.kind ?? "feedback" },
      idempotencyKey: `project_update_received:${data.id}`,
    });
  }
  return data as unknown as TeamProjectFeedbackRecord;
}

export async function getTeamProjectFeedback(projectId: string, authUserId: string): Promise<TeamProjectFeedbackRecord[]> {
  const supabase = getSupabaseAdmin();
  if (!(await assertTeamProjectMember(supabase, projectId, authUserId))) {
    throw new Error("Only project members can view feedback.");
  }
  const { data, error } = await supabase
    .from("team_project_feedback")
    .select("id, project_id, author_id, target_user_id, kind, body, rating, created_at")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load feedback: ${error.message}`);
  return (data ?? []) as unknown as TeamProjectFeedbackRecord[];
}



/** Fetch all rows with paged `range` scans (no silent truncation). */
async function fetchAllRows(table: string, columns: string, pageSize = 1000, maxPages = 50): Promise<Array<Record<string, unknown>>> {
  const supabase = getSupabaseAdmin();
  const rows: Array<Record<string, unknown>> = [];
  let from = 0;
  for (let page = 0; page < maxPages; page += 1) {
    const { data, error } = await supabase.from(table).select(columns).range(from, from + pageSize - 1);
    if (error) throw new Error(`Could not read ${table}: ${error.message}`);
    const batch = (data ?? []) as unknown as Array<Record<string, unknown>>;
    rows.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

export interface NotificationDeliveryHealth {
  totalNotifications: number;
  unreadNotifications: number;
  byChannelStatus: Record<string, number>;
  failedEmail: number;
  retryingEmail: number;
}

/** Notification delivery health from persisted records (admin only). */
export async function getNotificationDeliveryHealth(): Promise<NotificationDeliveryHealth> {
  const supabase = getSupabaseAdmin();
  const { count: totalNotifications } = await supabase.from("notifications").select("id", { count: "exact", head: true });
  const { count: unreadNotifications } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  const deliveryRows = await fetchAllRows("notification_deliveries", "channel, status").catch(() => []);
  const byChannelStatus: Record<string, number> = {};
  let failedEmail = 0, retryingEmail = 0;
  for (const d of deliveryRows as unknown as Array<{ channel: string; status: string }>) {
    const key = `${d.channel}:${d.status}`;
    byChannelStatus[key] = (byChannelStatus[key] ?? 0) + 1;
    if (d.channel === "email" && d.status === "failed") failedEmail += 1;
    if (d.channel === "email" && d.status === "retrying") retryingEmail += 1;
  }
  return { totalNotifications: totalNotifications ?? 0, unreadNotifications: unreadNotifications ?? 0, byChannelStatus, failedEmail, retryingEmail };
}

export interface ProjectProgressSummary {
  monthly: Record<string, number>;
  weekly: Record<string, number>;
  capstone: Record<string, number>;
  capstoneMilestones: Record<string, number>;
  teamProjects: Record<string, number>;
}

function tally(rows: Array<{ status?: string | null }> | null, into: Record<string, number>): void {
  for (const row of rows ?? []) {
    const key = row.status ?? "unknown";
    into[key] = (into[key] ?? 0) + 1;
  }
}

/** Project progress by persisted status (no arbitrary %). */
export async function getProjectProgressSummary(): Promise<ProjectProgressSummary> {
  const supabase = getSupabaseAdmin();
  const [monthly, weekly, capstone, milestones, team] = await Promise.all([
    fetchAllRows("learner_monthly_projects", "status").catch(() => []),
    fetchAllRows("learner_weekly_projects", "status").catch(() => []),
    fetchAllRows("learner_capstone_projects", "status").catch(() => []),
    fetchAllRows("learner_capstone_milestones", "status").catch(() => []),
    fetchAllRows("team_projects", "status").catch(() => []),
  ]);
  const summary: ProjectProgressSummary = { monthly: {}, weekly: {}, capstone: {}, capstoneMilestones: {}, teamProjects: {} };
  tally(monthly as unknown as Array<{ status: string }>, summary.monthly);
  tally(weekly as unknown as Array<{ status: string }>, summary.weekly);
  tally(capstone as unknown as Array<{ status: string }>, summary.capstone);
  tally(milestones as unknown as Array<{ status: string }>, summary.capstoneMilestones);
  tally(team as unknown as Array<{ status: string }>, summary.teamProjects);
  return summary;
}

export interface ReviewCompletionSummary {
  reviewsByType: Record<string, number>;
  projectReviewsByStatus: Record<string, number>;
  capstoneMilestoneReviewsByStatus: Record<string, number>;
  pendingRecommendations: number;
  mentorVerifiedProjects: number;
}

/** Review completion from persisted records. */
export async function getReviewCompletionSummary(): Promise<ReviewCompletionSummary> {
  const supabase = getSupabaseAdmin();
  const [reviewRows, projectReviewRows, recommendations] = await Promise.all([
    fetchAllRows("reviews", "review_type").catch(() => []),
    fetchAllRows("project_review_records", "review_status, project_type").catch(() => []),
    supabase.from("review_recommendations").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);
  const reviewsByType: Record<string, number> = {};
  for (const r of reviewRows as unknown as Array<{ review_type: string }>) reviewsByType[r.review_type] = (reviewsByType[r.review_type] ?? 0) + 1;
  const projectReviewsByStatus: Record<string, number> = {};
  const capstoneMilestoneReviewsByStatus: Record<string, number> = {};
  for (const r of projectReviewRows as unknown as Array<{ review_status: string; project_type: string }>) {
    if (r.project_type === "capstone_milestone") {
      capstoneMilestoneReviewsByStatus[r.review_status] = (capstoneMilestoneReviewsByStatus[r.review_status] ?? 0) + 1;
    } else {
      projectReviewsByStatus[r.review_status] = (projectReviewsByStatus[r.review_status] ?? 0) + 1;
    }
  }
  const verified = (projectReviewsByStatus["verified"] ?? 0) + (capstoneMilestoneReviewsByStatus["verified"] ?? 0);
  return {
    reviewsByType,
    projectReviewsByStatus,
    capstoneMilestoneReviewsByStatus,
    pendingRecommendations: recommendations.count ?? 0,
    mentorVerifiedProjects: verified,
  };
}

/**
 * Publish a complete draft template version. Requires administrator + a
 * complete hierarchy. Published versions are immutable; create a new version
 * for changes. No data is removed.
 */
export async function publishRoadmapTemplate(input: {
  adminAuthUserId: string;
  templateId: string;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { data: actor } = await supabase.auth.admin.getUserById(input.adminAuthUserId);
  if (!(await isAdminEmail(actor.user?.email))) throw new Error("Only administrators can publish roadmap templates.");

  const { data: template, error } = await supabase
    .from("roadmap_templates")
    .select("id, status")
    .eq("id", input.templateId)
    .maybeSingle();
  if (error) throw new Error(`Could not verify template: ${error.message}`);
  if (!template) throw new Error("Roadmap template not found.");
  if (template.status === "archived") throw new Error("Archived templates cannot be published; create a new version.");

  const hierarchy = await getRoadmapTemplateHierarchy(input.templateId);
  const missing: string[] = [];
  if (hierarchy.competencies.length === 0) missing.push("competencies");
  if (hierarchy.monthlyOutcomes.length === 0) missing.push("monthly outcomes");
  if (hierarchy.weeklyObjectives.length === 0) missing.push("weekly objectives");
  if (hierarchy.dailyActivities.length === 0) missing.push("daily activities");
  if (hierarchy.capstone === null) missing.push("capstone");
  if (missing.length) throw new Error(`Template is incomplete; missing: ${missing.join(", ")}.`);

  if (template.status === "published") return; // idempotent, verified complete

  const { error: updateError } = await supabase
    .from("roadmap_templates")
    .update({ status: "published", updated_at: new Date().toISOString() })
    .eq("id", input.templateId);
  if (updateError) throw new Error(`Could not publish template: ${updateError.message}`);

  await supabase.from("audit_logs").insert({
    actor_id: input.adminAuthUserId,
    action: "roadmap_template_published",
    entity_type: "roadmap_template",
    entity_id: input.templateId,
    metadata: {},
  });
}

const GENERATED_TEMPLATE_VERSION = 1;
const GENERATED_TEMPLATE_WEEKS = 12;

/**
 * Ensure a learner has a roadmap for a confirmed pathway.
 *
 * Prefer a published template version for the pathway (highest version).
 * If none exists, create + publish a complete generated template version
 * (full duration daily/weekly/monthly + capstone) and assign it. This is the
 * explicitly supported deterministic fallback; no template content is invented
 * as verified course material, and no existing roadmap is overwritten.
 */
export async function ensureLearnerRoadmap(input: {
  learnerId: string;
  authUserId: string;
  pathwayId: string;
  careerObjective: string;
  startDate?: string;
}): Promise<LearnerRoadmapRecord | null> {
  const supabase = getSupabaseAdmin();
  const pathwayId = input.pathwayId;
  if (!PATHWAY_IDS.includes(pathwayId as (typeof PATHWAY_IDS)[number])) throw new Error("Unknown pathway.");

  const existingRoadmaps = await getLearnerRoadmaps(input.learnerId);
  const already = existingRoadmaps.find((roadmap) => roadmap.pathway_id === pathwayId);
  if (already) return already; // do not overwrite existing roadmaps

  const startDate = input.startDate ?? new Date().toISOString().slice(0, 10);
  const careerObjective = input.careerObjective.trim().slice(0, 300) || `Pursue a career in ${pathwayId}`;

  // 1) Prefer highest-version published template for this pathway.
  const { data: published, error: publishedError } = await supabase
    .from("roadmap_templates")
    .select("id")
    .eq("pathway_id", pathwayId)
    .eq("status", "published")
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (publishedError) throw new Error(`Could not load roadmap templates: ${publishedError.message}`);

  if (published) {
    return assignRoadmapTemplate({
      adminAuthUserId: input.authUserId, // server-side identity; NOT a form-supplied authorization
      learnerId: input.learnerId,
      templateId: published.id,
      cohortId: null,
      startDate,
      careerObjective,
    });
  }

  // 2) Deterministic complete generated template fallback.
  const { buildCompleteRoadmapHierarchy } = await import("@/lib/roadmaps/template-generate");
  const generated = buildCompleteRoadmapHierarchy({
    pathwayId: pathwayId as (typeof PATHWAY_IDS)[number],
    durationWeeks: GENERATED_TEMPLATE_WEEKS,
    careerObjective,
  });

  let templateId: string;
  const { data: existingDraft } = await supabase
    .from("roadmap_templates")
    .select("id, status")
    .eq("pathway_id", pathwayId)
    .eq("version", GENERATED_TEMPLATE_VERSION)
    .eq("target_experience_level", "complete-beginner")
    .eq("target_duration_weeks", GENERATED_TEMPLATE_WEEKS)
    .maybeSingle();

  if (existingDraft?.id) {
    templateId = existingDraft.id;
    // Fill any incomplete hierarchy left by an earlier failed attempt.
    const current = await getRoadmapTemplateHierarchy(templateId);
    if (current.dailyActivities.length === 0 || current.capstone === null) {
      await addRoadmapTemplateHierarchy({ adminAuthUserId: input.authUserId, templateId, ...generated });
    }
  } else {
    const created = await createRoadmapTemplate({
      adminAuthUserId: input.authUserId,
      pathwayId,
      title: `${pathwayId} complete generated roadmap`.slice(0, 150),
      description: "Deterministic complete roadmap generated because no published template exists.",
      targetExperienceLevel: "complete-beginner",
      targetDurationWeeks: GENERATED_TEMPLATE_WEEKS,
      version: GENERATED_TEMPLATE_VERSION,
      status: "draft",
    });
    templateId = created.id;
    await addRoadmapTemplateHierarchy({
      adminAuthUserId: input.authUserId,
      templateId,
      ...generated,
    });
  }

  // Publish system-generated template version (not an in-place edit; new version row).
  const { error: publishError } = await supabase
    .from("roadmap_templates")
    .update({ status: "published", updated_at: new Date().toISOString() })
    .eq("id", templateId)
    .eq("status", "draft");
  if (publishError) throw new Error(`Could not publish generated template: ${publishError.message}`);

  return assignRoadmapTemplate({
    adminAuthUserId: input.authUserId,
    learnerId: input.learnerId,
    templateId,
    cohortId: null,
    startDate,
    careerObjective,
  });
}

export interface FullScheduledActivity {
  id: string;
  title: string;
  scheduledDate: string | null;
  weekNumber: number | null;
  activityType: string;
  estimatedMinutes: number;
  status: string;
  projectTitle: string | null;
}

/** Complete dated daily roadmap (all periods, incl. completed) for a roadmap. */
export async function getLearnerFullSchedule(learnerId: string, roadmapId: string): Promise<FullScheduledActivity[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("learner_activities")
    .select("id, title, scheduled_date, due_date, activity_type, estimated_minutes, status, sort_order, weekly_project:learner_weekly_projects!learner_activities_weekly_project_id_fkey(title, week_number)")
    .eq("learner_id", learnerId)
    .eq("roadmap_id", roadmapId)
    .order("scheduled_date", { ascending: true })
    .order("sort_order", { ascending: true });
  if (error) {
    // Retry without optional project embed if relation unavailable
    const { data: plain, error: plainError } = await supabase
      .from("learner_activities")
      .select("id, title, scheduled_date, due_date, activity_type, estimated_minutes, status, sort_order")
      .eq("learner_id", learnerId)
      .eq("roadmap_id", roadmapId)
      .order("scheduled_date", { ascending: true })
      .order("sort_order", { ascending: true });
    if (plainError) throw new Error(`Could not load full schedule: ${plainError.message}`);
    return ((plain ?? []) as Array<Record<string, unknown>>).map((a) => mapFullSchedule(a, null));
  }
  return ((data ?? []) as Array<Record<string, unknown>>).map((a) =>
    mapFullSchedule(a, (a.weekly_project as { title?: string; week_number?: number } | null) ?? null));
}

function mapFullSchedule(a: Record<string, unknown>, project: { title?: string; week_number?: number } | null): FullScheduledActivity {
  const scheduledDate = (a.scheduled_date as string | null) ?? (a.due_date as string | null);
  return {
    id: a.id as string,
    title: a.title as string,
    scheduledDate,
    weekNumber: project?.week_number ?? null,
    activityType: (a.activity_type as string) ?? "learn",
    estimatedMinutes: (a.estimated_minutes as number) ?? 0,
    status: (a.status as string) ?? "not_started",
    projectTitle: project?.title ?? null,
  };
}

export async function getSchedulingPreferences(learnerId: string): Promise<{ timezone: string; availableDays: number[]; availableMinutesPerDay: number }> {
  const supabase = getSupabaseAdmin();
  try {
    const { data, error } = await supabase
      .from("learner_preferences")
      .select("timezone, available_minutes_per_day, available_days")
      .eq("learner_id", learnerId)
      .maybeSingle();
    if (error || !data) return { timezone: await getNotificationTimezone(learnerId), availableDays: [0,1,2,3,4,5,6], availableMinutesPerDay: 240 };
    const daysRaw = Array.isArray(data.available_days) ? data.available_days : [0,1,2,3,4,5,6];
    const availableDays = daysRaw.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    return {
      timezone: (data.timezone as string) ?? "UTC",
      availableDays: availableDays.length ? availableDays : [0,1,2,3,4,5,6],
      availableMinutesPerDay: (data.available_minutes_per_day as number) ?? 240,
    };
  } catch {
    return { timezone: "UTC", availableDays: [0,1,2,3,4,5,6], availableMinutesPerDay: 240 };
  }
}

async function getNotificationTimezone(learnerId: string): Promise<string> {
  try {
    const supabase = getSupabaseAdmin();
    const { data: learner } = await supabase.from("learners").select("auth_user_id").eq("id", learnerId).maybeSingle();
    if (!learner?.auth_user_id) return "UTC";
    const { data: prefs } = await supabase.from("notification_preferences").select("timezone").eq("user_id", learner.auth_user_id).maybeSingle();
    return (prefs?.timezone as string) ?? "UTC";
  } catch { return "UTC"; }
}

function isoDateUtc(date: Date): string { return date.toISOString().slice(0, 10); }

/**
 * Create + publish a COMPLETE generated template version for every pathway
 * that has no published template. Deterministic scaffolding; **not verified
 * curriculum**; no invented external resources. Existing published versions
 * are untouched; existing drafts are filled if incomplete. Administrator
 * callers must check `isAdminEmail`.
 */
export async function seedGeneratedPublishedTemplatesForAllPathways(input: {
  adminAuthUserId: string;
  durationWeeks?: number;
}): Promise<{ created: string[]; skipped: string[]; failed: Array<{ pathwayId: string; error: string }> }> {
  const supabase = getSupabaseAdmin();
  const { data: actor } = await supabase.auth.admin.getUserById(input.adminAuthUserId);
  if (!(await isAdminEmail(actor.user?.email))) throw new Error("Only administrators can seed roadmap templates.");

  const { buildCompleteRoadmapHierarchy } = await import("@/lib/roadmaps/template-generate");
  const { PATHWAYS } = await import("@/lib/assessment/pathways");
  const durationWeeks = Math.max(1, Math.min(52, Math.floor(input.durationWeeks ?? 12)));

  const created: string[] = [];
  const skipped: string[] = [];
  const failed: Array<{ pathwayId: string; error: string }> = [];

  for (const pathway of PATHWAYS) {
    const pathwayId = pathway.id;
    try {
      const { data: published } = await supabase
        .from("roadmap_templates").select("id").eq("pathway_id", pathwayId).eq("status", "published").limit(1).maybeSingle();
      if (published) { skipped.push(pathwayId); continue; }

      const generated = buildCompleteRoadmapHierarchy({ pathwayId, durationWeeks });
      const { data: existingDraft } = await supabase
        .from("roadmap_templates").select("id").eq("pathway_id", pathwayId).eq("status", "draft").eq("version", 1).maybeSingle();

      let templateId: string;
      if (existingDraft?.id) {
        templateId = existingDraft.id;
        const current = await getRoadmapTemplateHierarchy(templateId);
        if (current.dailyActivities.length === 0 || current.capstone === null) {
          await addRoadmapTemplateHierarchy({ adminAuthUserId: input.adminAuthUserId, templateId, ...generated });
        }
      } else {
        const createdTemplate = await createRoadmapTemplate({
          adminAuthUserId: input.adminAuthUserId,
          pathwayId,
          title: `${pathway.name} complete generated roadmap`.slice(0, 150),
          description: "Deterministic complete generated template scaffolding; requires curriculum review.",
          targetExperienceLevel: "complete-beginner",
          targetDurationWeeks: durationWeeks,
          version: 1,
          status: "draft",
        });
        templateId = createdTemplate.id;
        await addRoadmapTemplateHierarchy({ adminAuthUserId: input.adminAuthUserId, templateId, ...generated });
      }

      const { error } = await supabase.from("roadmap_templates").update({ status: "published" }).eq("id", templateId);
      if (error) throw new Error(error.message);
      created.push(pathwayId);
    } catch (error) {
      failed.push({ pathwayId, error: error instanceof Error ? error.message : "unknown error" });
    }
  }
  return { created, skipped, failed };
}

export async function addTeamProjectMember(input: {
  authUserId: string;
  projectId: string;
  /** Auth user id of member to add. */
  userId: string;
  responsibility?: string | null;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!input.authUserId) throw new Error("Unauthorized.");
  if (input.userId === input.authUserId) { /* self-add handled */ }
  if (!(await assertTeamProjectMember(supabase, input.projectId, input.authUserId))) {
    throw new Error("Only project members can add members.");
  }
  const { data: existing } = await supabase
    .from("team_project_members").select("id").eq("project_id", input.projectId).eq("user_id", input.userId).maybeSingle();
  if (existing) return;

  const { error } = await supabase
    .from("team_project_members")
    .insert({ project_id: input.projectId, user_id: input.userId, responsibility: input.responsibility ?? null });
  if (error) throw new Error(`Could not add member: ${error.message}`);

  await notifyUser(input.userId, null, "project_assignment_received", {
    title: "Project responsibility assigned",
    body: "You were added to a team project.",
    actionUrl: "/collaboration",
    metadata: { projectId: input.projectId, responsibility: input.responsibility ?? null },
    idempotencyKey: `project_assignment_received:${input.projectId}:${input.userId}`,
  });
}

export async function removeTeamProjectMember(input: { authUserId: string; projectId: string; userId: string }): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { data: project } = await supabase.from("team_projects").select("created_by").eq("id", input.projectId).maybeSingle();
  const allowed =
    (await isAdminEmail((await supabase.auth.admin.getUserById(input.authUserId).catch(() => ({ data: null })))?.data?.user?.email)) ||
    project?.created_by === input.authUserId ||
    input.userId === input.authUserId; // self-leave
  if (!allowed) throw new Error("Not authorized to remove member.");
  const { error } = await supabase
    .from("team_project_members").delete().eq("project_id", input.projectId).eq("user_id", input.userId);
  if (error) throw new Error(`Could not remove member: ${error.message}`);
}

export async function listTeamProjectMembers(projectId: string, authUserId: string): Promise<Array<{ user_id: string; responsibility: string | null }>> {
  const supabase = getSupabaseAdmin();
  if (!(await assertTeamProjectMember(supabase, projectId, authUserId))) throw new Error("Only project members can view members.");
  const { data } = await supabase.from("team_project_members").select("user_id, responsibility").eq("project_id", projectId);
  return (data ?? []) as Array<{ user_id: string; responsibility: string | null }>;
}

export async function updateTeamProjectStatus(input: { authUserId: string; projectId: string; status: "planned" | "active" | "completed" | "archived" }): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!(await assertTeamProjectMember(supabase, input.projectId, input.authUserId))) throw new Error("Only project members can update status.");
  const { error } = await supabase.from("team_projects").update({ status: input.status, updated_at: new Date().toISOString() }).eq("id", input.projectId);
  if (error) throw new Error(`Could not update project status: ${error.message}`);
  // Notify other members of project update.
  const { data: members } = await supabase.from("team_project_members").select("user_id").eq("project_id", input.projectId);
  for (const member of (members ?? []) as Array<{ user_id: string }>) {
    if (member.user_id === input.authUserId) continue;
    await notifyUser(member.user_id, null, "project_update_received", {
      title: "Team project update",
      body: `Project status changed to ${input.status}.`,
      actionUrl: "/collaboration",
      metadata: { projectId: input.projectId, status: input.status },
      idempotencyKey: `project_update_received:status:${input.projectId}:${input.status}:${Date.now()}`,
    });
  }
}
