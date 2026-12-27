/**
 * The seed exercise catalogue (D9, ADR-0005) — a starter set of common
 * strength exercises present from first launch, so the logging critical
 * path (Principle II) never starts from a true empty state.
 *
 * `specs/006-settings-data` research.md §1: this module, and wiring it
 * into `src/presentation/main.tsx`'s first-launch check, closes a
 * pre-existing gap — D9/ADR-0005 was already `Accepted`/`Closed`, but
 * nothing in `src/` seeded anything before this spec. It is also this
 * spec's own dependency: FR-016 (delete-everything) needs a seed list to
 * reset the catalogue to.
 *
 * Twelve exercises, covering the major strength movements (squat, hinge,
 * horizontal/vertical push, horizontal/vertical pull, lunge, core) — enough
 * for FR-1's "most-used and recent first" ordering from first launch,
 * without trying to be exhaustive (ADR-0005: full editability mitigates
 * any one list not matching every training style).
 */
import type { Exercise } from '@/domain/exercise';
import { newExerciseId } from '@/application/logging/ids';

interface SeedExerciseDefinition {
  canonicalName: string;
  muscleGroups: string[];
  unilateral?: boolean;
}

const SEED_DEFINITIONS: SeedExerciseDefinition[] = [
  {
    canonicalName: 'Back Squat',
    muscleGroups: ['quadriceps', 'glutes'],
  },
  {
    canonicalName: 'Front Squat',
    muscleGroups: ['quadriceps', 'core'],
  },
  {
    canonicalName: 'Deadlift',
    muscleGroups: ['hamstrings', 'glutes', 'back'],
  },
  {
    canonicalName: 'Romanian Deadlift',
    muscleGroups: ['hamstrings', 'glutes'],
  },
  {
    canonicalName: 'Bench Press',
    muscleGroups: ['chest', 'triceps', 'shoulders'],
  },
  {
    canonicalName: 'Overhead Press',
    muscleGroups: ['shoulders', 'triceps'],
  },
  {
    canonicalName: 'Barbell Row',
    muscleGroups: ['back', 'biceps'],
  },
  {
    canonicalName: 'Pull-Up',
    muscleGroups: ['back', 'biceps'],
  },
  {
    canonicalName: 'Hip Thrust',
    muscleGroups: ['glutes', 'hamstrings'],
  },
  {
    canonicalName: 'Walking Lunge',
    muscleGroups: ['quadriceps', 'glutes'],
    unilateral: true,
  },
  {
    canonicalName: 'Plank',
    muscleGroups: ['core'],
  },
  {
    canonicalName: 'Bicep Curl',
    muscleGroups: ['biceps'],
  },
];

/**
 * Builds a fresh seed catalogue — one call per install/reset, with new
 * `crypto.randomUUID()`-derived ids each time (`newExerciseId()`), per
 * ADR-0005's own note that seed ids are not deterministic across installs
 * (`specs/001-log-a-session/research.md` §2).
 */
export function buildSeedCatalogue(): Exercise[] {
  const createdAt = new Date().toISOString();
  return SEED_DEFINITIONS.map((definition) => ({
    createdAt,
    id: newExerciseId(),
    canonicalName: definition.canonicalName,
    aliases: [],
    muscleGroups: definition.muscleGroups,
    defaultLoadType: 'weight',
    defaultVolumeKind: 'reps',
    trackEffort: false,
    unilateral: definition.unilateral ?? false,
    discipline: 'Strength',
  }));
}
