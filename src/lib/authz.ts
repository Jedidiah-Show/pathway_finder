export function assertOwnedLearner(
  authUserId: string,
  formLearnerId: string | null | undefined,
  resolvedLearnerId: string,
): void {
  if (!authUserId || !resolvedLearnerId) {
    throw new Error("Unauthorized learner mutation.");
  }
  if (formLearnerId && formLearnerId !== resolvedLearnerId) {
    throw new Error("Learner identity mismatch.");
  }
}

export function assertMentorOrAdmin(
  isAdmin: boolean,
  hasActiveAssignment: boolean,
): void {
  if (!isAdmin && !hasActiveAssignment) {
    throw new Error("Unauthorized mentor operation.");
  }
}

export function assertProjectReviewAccess(
  isAdmin: boolean,
  hasActiveAssignment: boolean,
  projectBelongsToLearner: boolean,
): void {
  assertMentorOrAdmin(isAdmin, hasActiveAssignment);
  if (!projectBelongsToLearner) {
    throw new Error("Project does not belong to this learner.");
  }
}
