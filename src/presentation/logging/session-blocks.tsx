/**
 * A session's blocks with their exercises and sets, all editable. Shared by
 * `LoggingScreen` (a new session) and `SessionDetailScreen` (a past one), so
 * both look and behave the same (spec 011 FR-007); each passes what an edit
 * does as `actions`.
 */
import type {
  AddSetInput,
  DraftBlock,
  DraftExerciseEntry,
  SetPrefill,
} from '@/application/logging/draft';
import type { Exercise } from '@/application/logging/use-cases';
import { toBlockViewModel } from '@/application/logging/view-models';
import { useSettingsStore } from '@/application/settings-store';
import { AddExerciseControl } from './add-exercise-control';
import { BlockCard } from './block-card';
import { ExerciseEntryCard } from './exercise-entry-card';
import { ExerciseSetList } from './exercise-set-list';
import type { ExerciseSetListProps } from './exercise-set-list';

export interface SessionBlocksActions {
  moveBlock: (fromIndex: number, toIndex: number) => void;
  renameBlock: (blockId: string, name: string | undefined) => void;
  deleteBlock: (blockId: string) => void;
  addExercise: (blockId: string, exerciseId: Exercise['id']) => void;
  /** Creates the exercise in the catalogue and adds it to the block. */
  createExercise: (blockId: string, name: string) => Promise<void>;
  /** Opens the exercise's own name and template for editing. */
  editExercise: (exercise: Exercise) => void;
  moveExerciseWithinBlock: (
    blockId: string,
    fromIndex: number,
    toIndex: number,
  ) => void;
  moveExerciseToBlock: (
    fromBlockId: string,
    entryId: string,
    toBlockId: string,
  ) => void;
  deleteExercise: (blockId: string, entryId: string) => void;
  addSet: (blockId: string, entryId: string, input: AddSetInput) => void;
  updateSet: (
    blockId: string,
    entryId: string,
    setId: string,
    input: AddSetInput,
  ) => void;
  deleteSet: (blockId: string, entryId: string, setId: string) => void;
}

export interface SessionBlocksProps extends Pick<
  ExerciseSetListProps,
  'newestSetId' | 'onNewestSetAnimationEnd' | 'onSetEditStart'
> {
  blocks: DraftBlock[];
  catalogue: Exercise[];
  search: (query: string) => Exercise[];
  actions: SessionBlocksActions;
  /** False hides every "Add exercise to block" (FR-028). */
  canAddExercises?: boolean;
  /** Help filling in the next set, where the screen offers it. */
  suggestFreeTextLoads?: (exerciseId: Exercise['id']) => string[];
  prefillNextSet?: (blockId: string, entryId: string) => SetPrefill | undefined;
}

export function SessionBlocks({
  blocks,
  catalogue,
  search,
  actions,
  canAddExercises = true,
  suggestFreeTextLoads,
  prefillNextSet,
  ...setListProps
}: SessionBlocksProps) {
  const settings = useSettingsStore((s) => s.settings);
  const blockVms = blocks.map((block, index) =>
    toBlockViewModel(block, index, catalogue),
  );

  const renderEntry = (
    block: DraftBlock,
    blockIndex: number,
    entry: DraftExerciseEntry,
    entryIndex: number,
  ) => {
    const exercise = catalogue.find((e) => e.id === entry.exerciseId);
    return (
      <ExerciseEntryCard
        key={entry.id}
        exerciseName={blockVms[blockIndex]!.entries[entryIndex]!.exerciseName}
        canMoveUp={entryIndex > 0}
        canMoveDown={entryIndex < block.exercises.length - 1}
        onMoveUp={() =>
          actions.moveExerciseWithinBlock(block.id, entryIndex, entryIndex - 1)
        }
        onMoveDown={() =>
          actions.moveExerciseWithinBlock(block.id, entryIndex, entryIndex + 1)
        }
        otherBlocks={blockVms
          .filter((vm) => vm.id !== block.id)
          .map((vm) => ({ id: vm.id, displayName: vm.displayName }))}
        onMoveToBlock={(toBlockId) =>
          actions.moveExerciseToBlock(block.id, entry.id, toBlockId)
        }
        onDelete={() => actions.deleteExercise(block.id, entry.id)}
        onEditExercise={
          exercise ? () => actions.editExercise(exercise) : undefined
        }
      >
        <ExerciseSetList
          exerciseName={exercise?.canonicalName}
          sets={entry.sets}
          loadKind={exercise?.defaultLoadType ?? 'none'}
          volumeKind={exercise?.defaultVolumeKind ?? 'reps'}
          trackEffort={exercise?.trackEffort ?? false}
          freeTextSuggestions={suggestFreeTextLoads?.(entry.exerciseId) ?? []}
          prefill={prefillNextSet?.(block.id, entry.id)}
          unit={settings.defaultUnit}
          quickIncrements={settings.quickIncrements}
          onAddSet={(input) => actions.addSet(block.id, entry.id, input)}
          onUpdateSet={(setId, input) =>
            actions.updateSet(block.id, entry.id, setId, input)
          }
          onDeleteSet={(setId) => actions.deleteSet(block.id, entry.id, setId)}
          {...setListProps}
        />
      </ExerciseEntryCard>
    );
  };

  return blocks.map((block, blockIndex) => {
    const { displayName } = blockVms[blockIndex]!;
    return (
      <BlockCard
        key={block.id}
        displayName={displayName}
        hasName={block.name !== undefined}
        subtitle={`${block.exercises.length} exercise${block.exercises.length === 1 ? '' : 's'}`}
        canMoveUp={blockIndex > 0}
        canMoveDown={blockIndex < blocks.length - 1}
        onMoveUp={() => actions.moveBlock(blockIndex, blockIndex - 1)}
        onMoveDown={() => actions.moveBlock(blockIndex, blockIndex + 1)}
        onRename={(name) => actions.renameBlock(block.id, name)}
        onDelete={() => actions.deleteBlock(block.id)}
        footer={
          canAddExercises ? (
            <AddExerciseControl
              buttonLabel="Add exercise to block"
              fieldLabel={`Add exercise to ${displayName}`}
              search={search}
              onSelectExercise={(exercise) =>
                actions.addExercise(block.id, exercise.id)
              }
              onCreateExercise={(name) =>
                actions.createExercise(block.id, name)
              }
            />
          ) : undefined
        }
      >
        {block.exercises.map((entry, entryIndex) =>
          renderEntry(block, blockIndex, entry, entryIndex),
        )}
      </BlockCard>
    );
  });
}
