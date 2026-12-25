/**
 * Diary search-by-exercise-name (ADR-0009, supersedes FR-6/FR-003's
 * jump-to-date). Reuses FR-7's own matcher (`shared/fuzzy-match.ts`)
 * against each session's derived exercise-name list rather than
 * introducing a second matching algorithm.
 */
import { matchExercise } from '@/shared/fuzzy-match';
import type { DiarySessionSummary } from './diary-summary';

export function filterSessionsByExerciseName(
  summaries: DiarySessionSummary[],
  query: string,
): DiarySessionSummary[] {
  const trimmed = query.trim();
  if (trimmed === '') return summaries;
  // Sessions repeat the same few exercises: match each name only once.
  const matches = new Map<string, boolean>();
  const nameMatches = (name: string): boolean => {
    let result = matches.get(name);
    if (result === undefined) {
      result = matchExercise(trimmed, [{ name, aliases: [] }]).length > 0;
      matches.set(name, result);
    }
    return result;
  };
  return summaries.filter((summary) =>
    summary.mainExerciseNames.some(nameMatches),
  );
}
