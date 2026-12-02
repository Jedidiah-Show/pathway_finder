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

  const targetExperience = template.target_experience_level as ExperienceLevel;
  const generated = generateCareerRoadmap({
    pathwayId: template.pathway_id as PathwayId,
    careerObjective: input.careerObjective.trim(),
    experienceLevel: targetExperience,
  });
  const persisted = buildPersistedCareerRoadmap(generated);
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
    .select("id, learner_id, pathway_id, career_objective, status, roadmap, template_id, template_version, start_date, target_end_date, cohort_id, created_at, updated_at")
    .eq("learner_id", learnerId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Could not load learner roadmaps: ${error.message}`);
  return (data ?? []) as unknown as LearnerRoadmapRecord[];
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
    })
    .select("id, learner_id, pathway_id, career_objective, status, roadmap, template_id, template_version, start_date, target_end_date, cohort_id, created_at, updated_at")
    .single();

  if (error || !data) {
    throw new Error(`Could not save learner roadmap: ${error?.message ?? "unknown error"}`);
  }
  const roadmap = data as unknown as LearnerRoadmapRecord;
  const persisted = input.roadmap as PersistedCareerRoadmap;

  if (persisted.dailyActivities?.length) {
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
  learnerId: string;
  roadmapId: string;
  activityId: string;
  status: DailyActivityStatus;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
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
  learnerId: string;
  activityId: string;
  evidenceType: string;
  title: string;
  description: string | null;
  externalUrl: string;
}): Promise<EvidenceRecord> {
  const supabase = getSupabaseAdmin();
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
  if (!admin && !assignment) throw new Error("This reviewer is not assigned to the learner.");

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
  created_at: string;
  updated_at: string;
}

export async function createReview(input: {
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
}): Promise<ReviewRecord> {
  const supabase = getSupabaseAdmin();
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
    })
    .select(
      "id, learner_id, activity_id, review_type, period_start, period_end, review_data, strengths, weaknesses, blockers, action_items, overall_feedback, status, reviewer_id, created_at, updated_at",
    )
    .single();

  if (error || !data) {
    throw new Error(`Could not save review: ${error?.message ?? "unknown error"}`);
  }
  return data as unknown as ReviewRecord;
}

export async function getReviewsForLearner(learnerId: string): Promise<ReviewRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("reviews")
    .select(
      "id, learner_id, activity_id, review_type, period_start, period_end, review_data, strengths, weaknesses, blockers, action_items, overall_feedback, status, reviewer_id, created_at, updated_at",
    )
    .eq("learner_id", learnerId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Could not load reviews: ${error.message}`);
  return (data ?? []) as unknown as ReviewRecord[];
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
  if (!admin && !assignment) throw new Error("This mentor is not assigned to the learner.");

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
    completionPercent: number;
  } | null;
}

export async function assignMentor(input: {
  cohortId: string | null;
  mentorId: string;
  learnerId: string;
}): Promise<MentorAssignmentRecord> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("mentor_assignments")
    .insert({
      cohort_id: input.cohortId,
      mentor_id: input.mentorId,
      learner_id: input.learnerId,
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

    const { data: submissions } = await supabase
      .from("submissions")
      .select("learner_id, scores, top_pathway_ids, answers")
      .eq("learner_id", assignment.learner_id)
      .order("created_at", { ascending: false });

    const progress =
      submissions?.length
        ? {
            totalActivities: submissions.length,
            completedActivities: submissions.length,
            completionPercent: 100,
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
  if (!admin && !assignment) throw new Error("This reviewer is not assigned to the learner.");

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
