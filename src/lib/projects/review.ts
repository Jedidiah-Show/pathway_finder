export function canVerifyProject(input: {
  acceptanceCriteria: unknown;
  criterionResults: string[];
  evidenceCount: number;
}): boolean {
  if (!Array.isArray(input.acceptanceCriteria) || input.acceptanceCriteria.length === 0) {
    return false;
  }
  if (!input.acceptanceCriteria.every((criterion) => typeof criterion === "string" && criterion.trim())) {
    return false;
  }
  const criteria = input.acceptanceCriteria as string[];
  const selected = new Set(input.criterionResults);
  return input.evidenceCount > 0
    && selected.size === input.criterionResults.length
    && selected.size === criteria.length
    && criteria.every((criterion) => selected.has(criterion));
}
