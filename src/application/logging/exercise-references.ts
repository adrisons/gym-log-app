/**
 * What merging or deleting an exercise does to whatever refers to it: a
 * session or a logging draft, both of which hold exercise entries inside
 * blocks. Shared by the logging store and every storage adapter (spec 011
 * FR-008), so the outcome never depends on where the data lives.
 */
import type { Exercise } from '@/domain/exercise';
import type { ExerciseId } from '@/domain/ids';
import type { Session } from '@/domain/session';
import type {
  BulkImportInput,
  ExerciseReplacement,
  LoggingDraft,
} from '@/application/ports/storage-port';

export interface WithExerciseEntries {
  blocks: { exercises: { exerciseId: ExerciseId }[] }[];
}

/** Every exercise that `contents` refer to. */
export function usedExerciseIds(
  contents: WithExerciseEntries[],
): Set<ExerciseId> {
  return new Set(
    contents.flatMap((content) =>
      content.blocks.flatMap((block) =>
        block.exercises.map((entry) => entry.exerciseId),
      ),
    ),
  );
}

export function referencesExercise(
  content: WithExerciseEntries,
  exerciseId: ExerciseId,
): boolean {
  return content.blocks.some((block) =>
    block.exercises.some((entry) => entry.exerciseId === exerciseId),
  );
}

/** Points every entry of `fromId` at `toId`, keeping its sets. */
export function repointExercise<T extends WithExerciseEntries>(
  content: T,
  fromId: ExerciseId,
  toId: ExerciseId,
): T {
  return {
    ...content,
    blocks: content.blocks.map((block) => ({
      ...block,
      exercises: block.exercises.map((entry) =>
        entry.exerciseId === fromId ? { ...entry, exerciseId: toId } : entry,
      ),
    })),
  };
}

/** Points `content` at the exercises that take the place of others. */
export function repointReplaced<T extends WithExerciseEntries>(
  content: T,
  replaced: ExerciseReplacement[],
): T {
  return replaced.reduce(
    (current, { from, into }) =>
      referencesExercise(current, from)
        ? repointExercise(current, from, into)
        : current,
    content,
  );
}

/** `input` with everything `stored` that named a replaced exercise, already
 * pointing at the one that takes its place. Every adapter stores this. */
export function withRepointedContent(
  input: BulkImportInput,
  stored: { sessions: Session[]; draft: LoggingDraft | undefined },
): BulkImportInput {
  const replaced = input.replacedExercises ?? [];
  if (replaced.length === 0) return input;
  const imported = new Set(input.sessions.map(({ id }) => id));
  const repointed = stored.sessions.flatMap((session) => {
    if (imported.has(session.id)) return [];
    const changed = repointReplaced(session, replaced);
    return changed === session ? [] : [changed];
  });
  const draft = input.loggingDraft ?? stored.draft;
  const loggingDraft = draft && repointReplaced(draft, replaced);
  return {
    ...input,
    // An import can name an exercise that only this device has.
    sessions: [
      ...input.sessions.map((session) => repointReplaced(session, replaced)),
      ...repointed,
    ],
    ...(loggingDraft && { loggingDraft }),
  };
}

/** The exercises that an import doesn't take the place of. */
export function withoutReplaced(
  exercises: Exercise[],
  { replacedExercises = [] }: BulkImportInput,
): Exercise[] {
  const gone = new Set(replacedExercises.map(({ from }) => from));
  return exercises.filter(({ id }) => !gone.has(id));
}

/** Removes every entry of `exerciseId` with its sets. A block left empty
 * stays (spec 001 FR-017). */
export function pruneExercise<T extends WithExerciseEntries>(
  content: T,
  exerciseId: ExerciseId,
): T {
  return {
    ...content,
    blocks: content.blocks.map((block) => ({
      ...block,
      exercises: block.exercises.filter(
        (entry) => entry.exerciseId !== exerciseId,
      ),
    })),
  };
}

/** The exercise that remains after a merge: its own name and defaults, plus
 * the other's name as an alias (spec 001 FR-017). */
export function absorbExercise(survivor: Exercise, loser: Exercise): Exercise {
  return {
    ...survivor,
    aliases: [...survivor.aliases, loser.canonicalName],
  };
}
