import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExerciseSetList } from '@/presentation/logging/exercise-set-list';
import type { DraftSet } from '@/application/logging/draft';

const baseProps = {
  loadKind: 'weight' as const,
  volumeKind: 'reps' as const,
  trackEffort: false,
  freeTextSuggestions: [],
  unit: 'kg' as const,
  quickIncrements: { durationSeconds: 5, distanceMetres: 50 },
};

const loggedSet: DraftSet = {
  id: 'set-1',
  volume: { kind: 'reps', count: 5 },
  load: { kind: 'weight', value: 100, unit: 'kg' },
  effort: 4,
  setKind: 'working',
  completed: true,
};

describe('ExerciseSetList (ADR-0010)', () => {
  it('edits a set in its own row: the summary is replaced by the inputs, not shown twice', async () => {
    render(
      <ExerciseSetList
        {...baseProps}
        sets={[loggedSet]}
        onAddSet={() => {}}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    await userEvent.click(
      screen.getByRole('button', { name: /5 100kg, edit set, hard/i }),
    );

    expect(
      screen.queryByRole('button', { name: /5 100kg, edit set/i }),
    ).not.toBeInTheDocument();
    expect(document.querySelectorAll('.set-summary')).toHaveLength(0);
    expect(screen.getByRole('spinbutton', { name: /reps/i })).toHaveValue(5);
    expect(screen.getByRole('spinbutton', { name: /weight/i })).toHaveValue(
      100,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(
      screen.getByRole('button', { name: /5 100kg, edit set, hard/i }),
    ).toBeInTheDocument();
  });

  it('opens the add form by default when the entry has no sets yet, with no "+ Add set" button', () => {
    render(
      <ExerciseSetList
        {...baseProps}
        sets={[]}
        onAddSet={() => {}}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    expect(
      screen.getByRole('spinbutton', { name: /weight/i }),
    ).toBeInTheDocument();
    // Only the form's own Confirm button ("Add set", disabled until
    // filled) is present — no separate "+ Add set" toggle to reopen it.
    expect(screen.getAllByRole('button', { name: 'Add set' })).toHaveLength(1);
  });

  it('collapses to a compact "+ Add set" button once the entry already has a logged set', () => {
    render(
      <ExerciseSetList
        {...baseProps}
        sets={[loggedSet]}
        onAddSet={() => {}}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    expect(
      screen.queryByRole('spinbutton', { name: /weight/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add set' })).toBeInTheDocument();
  });

  it('shows the set’s reps and load in the table, with effort reaching screen readers via the row’s accessible name but not shown as visible text', () => {
    render(
      <ExerciseSetList
        {...baseProps}
        sets={[loggedSet]}
        onAddSet={() => {}}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    expect(
      screen.getByRole('button', { name: /5 100kg, edit set, hard/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('100kg')).toBeInTheDocument();
    expect(screen.queryByText('- Hard')).not.toBeInTheDocument();
  });

  it('confirming the add form closes it back to the "+ Add set" button', async () => {
    const onAddSet = vi.fn();
    render(
      <ExerciseSetList
        {...baseProps}
        sets={[]}
        onAddSet={onAddSet}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    await userEvent.type(
      screen.getByRole('spinbutton', { name: /weight/i }),
      '60',
    );
    await userEvent.type(
      screen.getByRole('spinbutton', { name: /^reps$/i }),
      '5',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add set' }));

    expect(onAddSet).toHaveBeenCalledWith({
      volume: { kind: 'reps', count: 5 },
      load: { kind: 'weight', value: 60, unit: 'kg' },
      setKind: 'working',
    });
    expect(
      screen.queryByRole('spinbutton', { name: /weight/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add set' })).toBeInTheDocument();
  });

  it('Cancel closes the add form without saving, back to the "+ Add set" button — even for an entry with zero sets', async () => {
    const onAddSet = vi.fn();
    render(
      <ExerciseSetList
        {...baseProps}
        sets={[loggedSet]}
        onAddSet={onAddSet}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Add set' }));
    expect(
      screen.getByRole('spinbutton', { name: /weight/i }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onAddSet).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('spinbutton', { name: /weight/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add set' })).toBeInTheDocument();
  });

  it('labels the load column "Load" for a weight-kind exercise', () => {
    render(
      <ExerciseSetList
        {...baseProps}
        sets={[loggedSet]}
        onAddSet={() => {}}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    expect(screen.getByRole('button', { name: 'Load' })).toBeInTheDocument();
  });

  it('labels the load column "Setting" instead of "Load" for a free-text-kind exercise', () => {
    const freeTextSet: DraftSet = {
      id: 'set-free-text',
      volume: { kind: 'reps', count: 8 },
      load: { kind: 'freeText', text: 'Level 5' },
      setKind: 'working',
      completed: true,
    };
    render(
      <ExerciseSetList
        {...baseProps}
        loadKind="freeText"
        sets={[freeTextSet]}
        onAddSet={() => {}}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    expect(screen.getByRole('button', { name: 'Setting' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Load' }),
    ).not.toBeInTheDocument();
  });

  it('offers Cancel on the add form even while the entry has zero recorded sets, closing back to "+ Add set" rather than leaving nothing to land on (ADR-0012 §4)', async () => {
    render(
      <ExerciseSetList
        {...baseProps}
        sets={[]}
        onAddSet={() => {}}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('button', { name: 'Add set' })).toBeInTheDocument();
  });

  it('shows no load column at all for a none-kind load, rather than a "—" placeholder (only entered data shows)', () => {
    const noneLoadSet: DraftSet = {
      id: 'set-none',
      volume: { kind: 'reps', count: 12 },
      load: { kind: 'none' },
      setKind: 'working',
      completed: true,
    };
    render(
      <ExerciseSetList
        {...baseProps}
        loadKind="none"
        sets={[noneLoadSet]}
        onAddSet={() => {}}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.queryByText('—')).not.toBeInTheDocument();
  });

  it('expands the Volume header across the empty Load column for a none-kind load with no historical loaded sets (PR #42)', () => {
    const noneLoadSet: DraftSet = {
      id: 'set-none',
      volume: { kind: 'duration', seconds: 15 },
      load: { kind: 'none' },
      setKind: 'working',
      completed: true,
    };
    render(
      <ExerciseSetList
        {...baseProps}
        loadKind="none"
        volumeKind="duration"
        sets={[noneLoadSet]}
        onAddSet={() => {}}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Duration' }).parentElement,
    ).toHaveClass('sets-header-cell--expand');
    // No second header cell/button for Load — a none-kind template with no
    // historical loaded sets has nothing to label there.
    expect(
      screen.queryByRole('button', { name: 'Load' }),
    ).not.toBeInTheDocument();
  });

  it('keeps a separate Load header (not expanded) when a none-kind template still has a historical set with a real load (ADR-0006, Copilot review PR #42)', () => {
    const historicalWeightSet: DraftSet = {
      id: 'set-historical',
      volume: { kind: 'reps', count: 8 },
      load: { kind: 'weight', value: 60, unit: 'kg' },
      setKind: 'working',
      completed: true,
    };
    render(
      <ExerciseSetList
        {...baseProps}
        loadKind="none"
        sets={[historicalWeightSet]}
        onAddSet={() => {}}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Reps' }).parentElement,
    ).not.toHaveClass('sets-header-cell--expand');
    expect(screen.getByRole('button', { name: 'Load' })).toBeInTheDocument();
  });

  it("attaches the effort suffix to the volume cell's accessible name, not an empty Load cell, for a none-kind load (Copilot review, PR #33)", () => {
    const noneLoadWithEffort: DraftSet = {
      id: 'set-none-effort',
      volume: { kind: 'reps', count: 12 },
      load: { kind: 'none' },
      effort: 4,
      setKind: 'working',
      completed: true,
    };
    render(
      <ExerciseSetList
        {...baseProps}
        loadKind="none"
        sets={[noneLoadWithEffort]}
        onAddSet={() => {}}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    // The effort word attaches to the reps cell's own value in the
    // accessible name (the only real value this set has) rather than an
    // empty Load cell — it's never rendered as visible text on the row.
    expect(
      screen.getByRole('button', { name: /12, edit set, hard/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^-\s*Hard$/)).not.toBeInTheDocument();
  });

  it("shows only a trailing delete (×) on a logged set's row — no menu — with Edit reached by tapping the row itself", async () => {
    const onDeleteSet = vi.fn();
    render(
      <ExerciseSetList
        {...baseProps}
        sets={[loggedSet]}
        onAddSet={() => {}}
        onUpdateSet={() => {}}
        onDeleteSet={onDeleteSet}
      />,
    );

    expect(
      screen.queryByRole('button', { name: /5 x 100kg - Hard actions/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Edit' }),
    ).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: /delete 5 x 100kg - hard/i }),
    );

    expect(onDeleteSet).toHaveBeenCalledWith('set-1');
  });

  it('tapping a logged set\'s row opens the form pre-filled with its own values, replacing the "+ Add set" button, with a Cancel', async () => {
    render(
      <ExerciseSetList
        {...baseProps}
        sets={[loggedSet]}
        onAddSet={() => {}}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    await userEvent.click(
      screen.getByRole('button', { name: /5 100kg, edit set, hard/i }),
    );

    expect(
      screen.queryByRole('button', { name: 'Add set' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /weight/i })).toHaveValue(
      100,
    );
    expect(
      screen.getByRole('button', { name: /save changes/i }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /^cancel$/i }));

    expect(screen.getByRole('button', { name: 'Add set' })).toBeInTheDocument();
  });

  it("confirming an edit calls onUpdateSet with the set's id, not onAddSet", async () => {
    const onAddSet = vi.fn();
    const onUpdateSet = vi.fn();
    render(
      <ExerciseSetList
        {...baseProps}
        sets={[loggedSet]}
        onAddSet={onAddSet}
        onUpdateSet={onUpdateSet}
        onDeleteSet={() => {}}
      />,
    );

    await userEvent.click(
      screen.getByRole('button', { name: /5 100kg, edit set, hard/i }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: /save changes/i }),
    );

    expect(onUpdateSet).toHaveBeenCalledWith(
      'set-1',
      expect.objectContaining({
        load: { kind: 'weight', value: 100, unit: 'kg' },
      }),
    );
    expect(onAddSet).not.toHaveBeenCalled();
  });

  it("reopens the add form automatically once the entry's last remaining set is deleted", async () => {
    function Wrapper() {
      const [sets, setSets] = useState<DraftSet[]>([loggedSet]);
      return (
        <ExerciseSetList
          {...baseProps}
          sets={sets}
          onAddSet={() => {}}
          onUpdateSet={() => {}}
          onDeleteSet={(setId) =>
            setSets((current) => current.filter((s) => s.id !== setId))
          }
        />
      );
    }
    render(<Wrapper />);

    expect(screen.getByRole('button', { name: 'Add set' })).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: /delete 5 x 100kg - hard/i }),
    );

    expect(
      screen.getByRole('spinbutton', { name: /weight/i }),
    ).toBeInTheDocument();
    // Only the form's own Confirm button remains — the "+ Add set" toggle
    // that was showing before the delete is gone now that the form itself
    // reopened.
    expect(screen.getAllByRole('button', { name: 'Add set' })).toHaveLength(1);
  });

  it('falls back to the "+ Add set" button when the set currently being edited is deleted while others remain (Copilot review, PR #27)', async () => {
    const secondSet: DraftSet = {
      id: 'set-2',
      volume: { kind: 'reps', count: 3 },
      load: { kind: 'weight', value: 50, unit: 'kg' },
      setKind: 'working',
      completed: true,
    };
    function Wrapper() {
      const [sets, setSets] = useState<DraftSet[]>([loggedSet, secondSet]);
      return (
        <>
          {/* The edited row is swapped for its form (no "×" of its own), so
              the set disappears from outside — e.g. an undo/sync. */}
          <button
            type="button"
            onClick={() =>
              setSets((current) => current.filter((s) => s.id !== loggedSet.id))
            }
          >
            remove externally
          </button>
          <ExerciseSetList
            {...baseProps}
            sets={sets}
            onAddSet={() => {}}
            onUpdateSet={() => {}}
            onDeleteSet={(setId) =>
              setSets((current) => current.filter((s) => s.id !== setId))
            }
          />
        </>
      );
    }
    render(<Wrapper />);

    // Edit the first set — its row is replaced in place by the form.
    await userEvent.click(
      screen.getByRole('button', { name: /5 100kg, edit set, hard/i }),
    );
    expect(
      screen.getByRole('button', { name: /save changes/i }),
    ).toBeInTheDocument();

    // The set currently open for editing stops existing.
    await userEvent.click(
      screen.getByRole('button', { name: 'remove externally' }),
    );

    // The entry still has one set (set-2), so this must fall back to the
    // compact "+ Add set" button — not render neither a form nor a button.
    expect(
      screen.queryByRole('button', { name: /save changes/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('spinbutton', { name: /weight/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add set' })).toBeInTheDocument();
  });

  it("resets an unconfirmed add-form value when the exercise's template changes mid-entry (Copilot review, PR #27: a value typed under the old kind must not be silently reinterpreted as the new one)", async () => {
    const { rerender } = render(
      <ExerciseSetList
        {...baseProps}
        loadKind="none"
        volumeKind="reps"
        sets={[]}
        onAddSet={() => {}}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    // Any other combination opens from the button, in a dialog.
    await userEvent.click(screen.getByRole('button', { name: 'Add set' }));
    await userEvent.type(screen.getByRole('textbox', { name: /^reps$/i }), '5');
    expect(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Add set',
      }),
    ).toBeEnabled();

    rerender(
      <ExerciseSetList
        {...baseProps}
        loadKind="none"
        volumeKind="duration"
        sets={[]}
        onAddSet={() => {}}
        onUpdateSet={() => {}}
        onDeleteSet={() => {}}
      />,
    );

    // A fresh, empty Duration field — never "5" carried over and
    // reinterpreted as 5 seconds — and Confirm stays disabled until the
    // user actually enters a duration.
    const durationField = screen.getByRole('spinbutton', {
      name: /duration/i,
    });
    expect(durationField).toHaveValue(null);
    expect(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Add set',
      }),
    ).toBeDisabled();
  });

  describe('set dialog for other field combinations (ADR-0034)', () => {
    const render_ = (props: { loadKind: 'bodyweight' | 'weight' }) => {
      const onAddSet = vi.fn();
      render(
        <ExerciseSetList
          {...baseProps}
          {...props}
          exerciseName="Pull-up"
          sets={[]}
          onAddSet={onAddSet}
          onUpdateSet={() => {}}
          onDeleteSet={() => {}}
        />,
      );
      return onAddSet;
    };

    it('opens only from "Add set", and records from the dialog', async () => {
      const onAddSet = render_({ loadKind: 'bodyweight' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Add set' }));
      const dialog = screen.getByRole('dialog', { name: 'Add set · Pull-up' });
      await userEvent.type(
        within(dialog).getByRole('textbox', { name: 'Reps' }),
        '8{Enter}',
      );

      expect(onAddSet).toHaveBeenCalledWith({
        volume: { kind: 'reps', count: 8 },
        load: { kind: 'bodyweight' },
        setKind: 'working',
      });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('keeps the weight-and-reps line form on the card', () => {
      render_({ loadKind: 'weight' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByRole('spinbutton', { name: 'Reps' })).toBeVisible();
    });
  });

  describe('Add set from the last set (ADR-0036)', () => {
    const second: DraftSet = {
      id: 'set-2',
      volume: { kind: 'reps', count: 3 },
      load: { kind: 'weight', value: 40, unit: 'lb' },
      effort: 2,
      setKind: 'working',
      completed: true,
    };
    const renderList = (onAddSet = vi.fn()) => {
      render(
        <ExerciseSetList
          {...baseProps}
          sets={[loggedSet, second]}
          onAddSet={onAddSet}
          onUpdateSet={() => {}}
          onDeleteSet={() => {}}
        />,
      );
      return onAddSet;
    };

    it('starts with its reps, load and unit, and records only once confirmed', async () => {
      const onAddSet = renderList();

      await userEvent.click(screen.getByRole('button', { name: 'Add set' }));

      expect(screen.getByRole('spinbutton', { name: 'Reps' })).toHaveValue(3);
      expect(
        screen.getByRole('spinbutton', { name: 'Weight (lb)' }),
      ).toHaveValue(40);
      expect(onAddSet).not.toHaveBeenCalled();

      await userEvent.click(screen.getByRole('button', { name: 'Add set' }));

      expect(onAddSet).toHaveBeenCalledWith({
        volume: { kind: 'reps', count: 3 },
        load: { kind: 'weight', value: 40, unit: 'lb' },
        setKind: 'working',
      });
    });

    it('keeps the copied unit if the set it came from is deleted meanwhile', async () => {
      const onAddSet = vi.fn();
      const list = (sets: DraftSet[]) => (
        <ExerciseSetList
          {...baseProps}
          sets={sets}
          onAddSet={onAddSet}
          onUpdateSet={() => {}}
          onDeleteSet={() => {}}
        />
      );
      const { rerender } = render(list([loggedSet, second]));
      await userEvent.click(screen.getByRole('button', { name: 'Add set' }));

      rerender(list([loggedSet]));
      await userEvent.click(screen.getByRole('button', { name: 'Add set' }));

      expect(onAddSet).toHaveBeenCalledWith(
        expect.objectContaining({
          load: { kind: 'weight', value: 40, unit: 'lb' },
        }),
      );
    });

    it.each([
      ['.set-summary__reps', 'Reps'],
      ['.set-summary__load', 'Weight (kg)'],
    ])(
      'editing focuses the field whose value was tapped (%s)',
      async (cell, field) => {
        renderList();
        const row = screen.getByRole('button', { name: /5 100kg, edit set/i });

        await userEvent.click(row.querySelector(cell)!);

        expect(screen.getByRole('spinbutton', { name: field })).toHaveFocus();
      },
    );
  });
});
