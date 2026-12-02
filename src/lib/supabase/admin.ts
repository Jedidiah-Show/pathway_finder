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
import {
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
  created_at: string;
  updated_at: string;
}

export async function getLearnerRoadmaps(learnerId: string): Promise<LearnerRoadmapRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("learner_roadmaps")
    .select(
      "id, learner_id, pathway_id, career_objective, status, roadmap, created_at, updated_at",
    )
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
    })
    .select(
      "id, learner_id, pathway_id, career_objective, status, roadmap, created_at, updated_at",
    )
    .single();

  if (error || !data) {
    throw new Error(`Could not save learner roadmap: ${error?.message ?? "unknown error"}`);
  }
  return data as unknown as LearnerRoadmapRecord;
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
      status: "draft",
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
