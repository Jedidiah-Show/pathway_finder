import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/lib/env";
import type { AnswerMap } from "@/lib/assessment/scoring";
import type {
  Availability,
  ExperienceLevel,
  SubmissionInput,
} from "@/lib/validation";
import { rankPathways } from "@/lib/assessment/scoring";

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
}

export const SUBMISSION_SELECT =
  "id, participant_id, result_token_hash, submission_fingerprint, answers, scores, top_pathway_ids, created_at, participants ( id, full_name, experience_level, availability, created_at )";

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
  }

  return {
    submissions,
    total: submissions.length,
    byExperience,
    byAvailability,
    byFirstChoice,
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
