/**
 * ADR-0010: one exercise entry's logged sets, plus the add/edit form for
 * it. Shared by `LoggingScreen` and `SessionDetailScreen` — both screens
 * used to duplicate this rendering inline; factored out once it grew
 * edit-in-place support, so the two never drift out of sync.
 *
 * The add/edit form only ever occupies one slot, toggled by local state:
 * - `'add'` — the ordinary "new set" form. Open by default only while the
 *   entry has no sets at all (nothing entered yet); once the first set is
 *   confirmed, or when the entry already had sets on mount, the slot
 *   collapses to a compact "+ Add set" button instead, to save space.
 * - `'edit'` — the same form, pre-filled from one specific already-logged
 *   set (reached by tapping that set's row). The form replaces that row in
 *   place (no duplicate summary above it) and hides the "+ Add set" button
 *   until Save/Cancel.
 * - `'closed'` — neither: the "+ Add set" button shows.
 *
 * Cancel closes the form without saving in either mode (add or edit), back
 * to the "+ Add set" button — including for an entry with zero recorded
 * sets, where the add form opens by default (ADR-0012 §4: opening the form
 * is no longer a commitment to entering a value). The "+ Add set" button
 * itself is unconditional on `sets.length`, so there is always somewhere
 * for Cancel to land.
 *
 * ADR-0034: only the weight-and-reps form sits on the line; every other
 * combination of fields opens in a dialog, and the set line appears once
 * saved.
 *
 * ADR-0019: the closed-state footer is two side-by-side buttons — "Add set"
 * (opens the form) and "Duplicate last set" (records a copy of the entry's
 * last set straight away, one tap). Duplicate only appears once there is a
 * set to copy.
 *
 * Deleting an entry's last remaining set reopens the `'add'` form
 * automatically (there is once again "no data entered").
 */
import { Fragment, useEffect, useState } from 'react';
import { Icon } from '@/presentation/design/icons';
import { Modal } from '@/presentation/design/modal';
import { SetRow, isInlineSetForm } from './set-row';
import type { VolumeKind } from './volume-input';
import { toSetSummaryViewModel } from '@/application/logging/view-models';
import type {
  AddSetInput,
  DraftSet,
  SetPrefill,
} from '@/application/logging/draft';
import type { Load } from '@/application/logging/use-cases';
import './logging.css';

export interface ExerciseSetListProps {
  /** Names the set dialog, which covers the exercise it belongs to. */
  exerciseName?: string | undefined;
  sets: DraftSet[];
  loadKind: Load['kind'];
  volumeKind: VolumeKind;
  trackEffort: boolean;
  freeTextSuggestions: string[];
  /** Add-mode prefill (FR-008) — the previous set's load/volume, or
   * `undefined` when there's none or the caller doesn't offer one. */
  prefill: SetPrefill | undefined;
  /** Settings' `defaultUnit` and `quickIncrements` (spec 006 FR-001/
   * SC-003), threaded down to `SetRow`. */
  unit: 'kg' | 'lb';
  quickIncrements: { durationSeconds: number; distanceMetres: number };
  onAddSet: (input: AddSetInput) => void;
  onUpdateSet: (setId: string, input: AddSetInput) => void;
  onDeleteSet: (setId: string) => void;
  /** The id of the set to mark for the entrance animation (`LoggingScreen`
   * only — `SessionDetailScreen` has no such marker). */
  newestSetId?: string | undefined;
  onNewestSetAnimationEnd?: ((setId: string) => void) | undefined;
  /** Called when a logged set opens for editing; the returned function runs
   * when that edit ends, including by this list unmounting (ADR-0027). Must
   * be referentially stable. */
  onSetEditStart?: (() => () => void) | undefined;
}

type FormState = 'add' | 'edit' | 'closed';

/** Sets table header label for the volume column
 * — this component renders for every `VolumeKind`, not just reps, so a
 * hard-coded "Reps" header misdescribed a Duration/Distance-tracked
 * exercise's own column. */
const VOLUME_COLUMN_LABEL: Record<VolumeKind, string> = {
  reps: 'Reps',
  duration: 'Duration',
  distance: 'Distance',
};

/** Sets table header label for the load column — a free-text load isn't a
 * "Load" in any measurable sense, it's a note on which machine/setting the
 * exercise was performed at (`FreeTextLoadInput`'s own "Machine / setting"
 * field label), so the header must call it that too rather than the
 * numeric-load word every other load kind actually earns. */
const LOAD_COLUMN_LABEL: Partial<Record<Load['kind'], string>> = {
  freeText: 'Setting',
};

export function ExerciseSetList({
  exerciseName,
  sets,
  loadKind,
  volumeKind,
  trackEffort,
  freeTextSuggestions,
  prefill,
  unit,
  quickIncrements,
  onAddSet,
  onUpdateSet,
  onDeleteSet,
  newestSetId,
  onNewestSetAnimationEnd,
  onSetEditStart,
}: ExerciseSetListProps) {
  // The line form is open on an empty entry; a dialog only ever opens from
  // a tap (ADR-0034).
  const inlineAdd = isInlineSetForm(loadKind, volumeKind, trackEffort);
  const [form, setForm] = useState<FormState>(
    sets.length === 0 && inlineAdd ? 'add' : 'closed',
  );
  const [editingSetId, setEditingSetId] = useState<string | undefined>(
    undefined,
  );

  // Two invariants enforced here, both by adjusting state during render
  // (React's documented pattern for "state that depends on a prop change",
  // https://react.dev/learn/you-might-not-need-an-effect) rather than in a
  // `useEffect`, which would cascade an extra render after the one that
  // already shows the stale, about-to-be-corrected state:
  //
  //  1. Deleting an entry's last remaining set reopens the add form
  //     automatically ("no data entered" again). Gated on `sets.length`
  //     actually *transitioning* to 0 (`prevSetsLength`), not merely being
  //     0 on this render — `onConfirm` below already calls `closeForm()`
  //     itself in the same event as `onAddSet`/`onUpdateSet`, and a caller
  //     whose own state update hasn't reached this component's `sets` prop
  //     yet (e.g. still `[]` right after the very first add) must not have
  //     that deliberate close immediately fought and reopened here.
  //  2. The set currently open for editing must still exist. It can stop
  //     existing without the entry itself becoming empty: the summary list
  //     stays visible, with its own per-set Delete, while a *different*
  //     row is being edited — deleting the very set being edited must not
  //     leave this component rendering neither a form nor a "+ Add set"
  //     button. Not transition-gated: nothing
  //     else in this component reacts to a delete, so there is no
  //     competing intent for this check to fight.
  const [prevSetsLength, setPrevSetsLength] = useState(sets.length);
  const lengthChanged = sets.length !== prevSetsLength;
  if (lengthChanged) setPrevSetsLength(sets.length);

  const [openHeaderTooltip, setOpenHeaderTooltip] = useState<
    'volume' | 'load' | undefined
  >(undefined);

  // A template change must neither leave the old kind of form behind nor
  // pop a dialog nobody asked for.
  const [prevInlineAdd, setPrevInlineAdd] = useState(inlineAdd);
  const templateChanged = inlineAdd !== prevInlineAdd;
  if (templateChanged) {
    setPrevInlineAdd(inlineAdd);
    if (form !== 'edit') {
      setForm(sets.length === 0 && inlineAdd ? 'add' : 'closed');
    }
  }

  if (lengthChanged && sets.length === 0) {
    setForm(inlineAdd ? 'add' : 'closed');
    setEditingSetId(undefined);
  } else if (form === 'edit' && !sets.some((s) => s.id === editingSetId)) {
    setForm('closed');
    setEditingSetId(undefined);
  }

  const editing = form === 'edit';
  useEffect(
    () => (editing ? onSetEditStart?.() : undefined),
    [editing, onSetEditStart],
  );

  function closeForm() {
    setForm('closed');
    setEditingSetId(undefined);
  }

  const editingSet =
    form === 'edit' ? sets.find((s) => s.id === editingSetId) : undefined;
  const lastSet = sets[sets.length - 1];
  const showForm = form === 'add' || (form === 'edit' && editingSet);
  const inline = editingSet
    ? isInlineSetForm(
        editingSet.load.kind,
        editingSet.volume?.kind ?? volumeKind,
        trackEffort,
      )
    : inlineAdd;

  const setRow = showForm && (
    <SetRow
      // Add mode's key includes the template fields, not just `'add'`
      // — otherwise editing the exercise's template (e.g. Reps →
      // Duration) mid-session doesn't remount this row, and a value
      // already typed under the old kind (e.g. "5" reps) gets silently
      // reinterpreted as the new one (5 seconds) instead of being
      // cleared.
      key={
        form === 'edit'
          ? `edit-${editingSetId}`
          : `add-${loadKind}-${volumeKind}-${trackEffort}`
      }
      prefill={form === 'add' ? prefill : undefined}
      editingSet={
        editingSet
          ? {
              load: editingSet.load,
              ...(editingSet.volume !== undefined
                ? { volume: editingSet.volume }
                : {}),
              ...(editingSet.effort !== undefined
                ? { effort: editingSet.effort }
                : {}),
            }
          : undefined
      }
      loadKind={loadKind}
      volumeKind={volumeKind}
      trackEffort={trackEffort}
      freeTextSuggestions={freeTextSuggestions}
      unit={unit}
      quickIncrements={quickIncrements}
      onConfirm={(input) => {
        if (form === 'edit' && editingSetId) {
          onUpdateSet(editingSetId, input);
        } else {
          onAddSet(input);
        }
        closeForm();
      }}
      onCancel={closeForm}
    />
  );

  // The header row also needs to show above the add form for an exercise
  // with zero recorded sets — otherwise its compact-row inputs (a plain
  // reps/weight pair with no field labels of their own, unlike the fuller
  // stacked form) render with nothing identifying which is which.
  const showHeaderRow = sets.length > 0 || (form === 'add' && inline);

  // The Load column only earns the Volume header's expanded width
  // (`--expand` below) when nothing will ever render a value in it — the
  // *current* template's `loadKind` alone isn't enough: ADR-0006 keeps an
  // already-recorded set's own load kind even after the template moves on,
  // so a `none`-kind template can still have historical sets carrying a
  // real Weight/FreeText load. Expanding the
  // header in that case would leave those rows' values sitting under no
  // column heading at all.
  const loadColumnEmpty =
    loadKind === 'none' && sets.every((s) => s.load.kind === 'none');

  return (
    <>
      {showHeaderRow && (
        <div className="sets-header-row">
          <span
            className={
              loadColumnEmpty
                ? 'sets-header-cell sets-header-cell--expand'
                : 'sets-header-cell'
            }
          >
            <button
              type="button"
              className="sets-header-cell__button"
              aria-expanded={openHeaderTooltip === 'volume'}
              onClick={() =>
                setOpenHeaderTooltip((current) =>
                  current === 'volume' ? undefined : 'volume',
                )
              }
            >
              {VOLUME_COLUMN_LABEL[volumeKind]}
            </button>
            {openHeaderTooltip === 'volume' && (
              <span className="sets-header-cell__tooltip" role="tooltip">
                {VOLUME_COLUMN_LABEL[volumeKind]}
              </span>
            )}
          </span>
          {/* Omitted outright, not just left empty, when there's nothing to
              label — an empty-but-present cell here would still consume a
              grid auto-placement slot ahead of the trailing delete-column
              spacer below, pushing that spacer onto a second row instead of
              column 3. */}
          {!loadColumnEmpty && (
            <span className="sets-header-cell">
              <button
                type="button"
                className="sets-header-cell__button"
                aria-expanded={openHeaderTooltip === 'load'}
                onClick={() =>
                  setOpenHeaderTooltip((current) =>
                    current === 'load' ? undefined : 'load',
                  )
                }
              >
                {LOAD_COLUMN_LABEL[loadKind] ?? 'Load'}
              </button>
              {openHeaderTooltip === 'load' && (
                <span className="sets-header-cell__tooltip" role="tooltip">
                  {LOAD_COLUMN_LABEL[loadKind] ?? 'Load'}
                </span>
              )}
            </span>
          )}
          <span className="sets-header-cell" aria-hidden="true" />
        </div>
      )}
      <ul className="set-list">
        {sets.map((set) => {
          const vm = toSetSummaryViewModel(set);
          const isNewest = vm.id === newestSetId;
          const className = [
            'set-summary',
            vm.effortTone && `set-summary--${vm.effortTone}`,
            isNewest && 'set-summary--new',
          ]
            .filter(Boolean)
            .join(' ');
          // The row being edited is swapped for the edit form in place —
          // the form's own inputs show the values, so the summary row
          // must not also render above it (duplicated data).
          if (inline && form === 'edit' && vm.id === editingSetId) {
            return (
              <li key={vm.id} className="set-row-wrapper">
                {setRow}
              </li>
            );
          }
          return (
            <Fragment key={vm.id}>
              <li
                className={className}
                {...(isNewest && onNewestSetAnimationEnd
                  ? { onAnimationEnd: () => onNewestSetAnimationEnd(vm.id) }
                  : {})}
              >
                {/* Tapping the row opens in-place edit (ExerciseSetList's
                  existing 'edit' form state) — the approved design shows
                  only a trailing "×" for delete, with no visible menu, so
                  Edit is reached from the row itself instead of a dropped
                  ⋮ menu item. A <button> wrapping the value cells (not the
                  whole <li>, which also hosts the delete control) keeps
                  this keyboard-operable without nesting an interactive
                  element inside another. */}
                <button
                  type="button"
                  className="set-summary__edit"
                  aria-label={`Edit ${vm.summaryLine}`}
                  onClick={(event) => {
                    // Safari doesn't focus a tapped button; `Modal` returns
                    // focus to whatever had it when it opened.
                    event.currentTarget.focus();
                    setEditingSetId(set.id);
                    setForm('edit');
                  }}
                >
                  {/* Empty, not a "—" placeholder, when this column's value
                    is absent (a load-only set with no volume, or a
                    none-kind load) — only entered data shows, a
                    pre-existing product rule this table must not regress
                    (test: "shows no load column at all for a none-kind
                    load"). Effort is deliberately not rendered here
                    (design refinement) — the row's own tone border already
                    reflects it, and `vm.summaryLine`'s effort wording still
                    reaches screen readers via the Edit/Delete aria-labels
                    below. */}
                  <span className="set-summary__reps">{vm.volumeColumn}</span>
                  <span className="set-summary__load">{vm.loadColumn}</span>
                </button>
                <button
                  type="button"
                  className="set-summary__delete"
                  aria-label={`Delete ${vm.summaryLine}`}
                  onClick={() => onDeleteSet(set.id)}
                >
                  <Icon name="close" />
                </button>
              </li>
            </Fragment>
          );
        })}
      </ul>

      {(form === 'closed' || !inline) && (
        <div className="set-add-actions">
          <button
            type="button"
            className="button button--icon-label button--outline"
            onClick={(event) => {
              event.currentTarget.focus();
              setForm('add');
            }}
          >
            <Icon name="plus" />
            Add set
          </button>
          {lastSet && (
            <button
              type="button"
              className="button button--icon-label"
              aria-label="Duplicate last set"
              onClick={() =>
                onAddSet({
                  ...(lastSet.volume !== undefined
                    ? { volume: lastSet.volume }
                    : {}),
                  load: lastSet.load,
                  ...(lastSet.effort !== undefined
                    ? { effort: lastSet.effort }
                    : {}),
                  setKind: lastSet.setKind,
                })
              }
            >
              <Icon name="copy" />
              {/* Short visible label so it never wraps beside "Add set"
                  (ADR-0020); the accessible name stays the full phrase. */}
              <span aria-hidden="true">Duplicate last</span>
            </button>
          )}
        </div>
      )}

      {form === 'add' && inline && setRow}

      {!inline && setRow && (
        <Modal
          title={[form === 'edit' ? 'Edit set' : 'Add set', exerciseName]
            .filter(Boolean)
            .join(' · ')}
          onClose={closeForm}
        >
          {setRow}
        </Modal>
      )}
    </>
  );
}
