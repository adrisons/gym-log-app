import { describe, expect, it, vi } from 'vitest';
import {
  recordChange,
  sameContent,
} from '@/application/logging/session-history';
import { useLoggingSession } from '@/application/logging/logging-store';
import type { ExerciseId } from '@/domain/ids';
import { InMemoryStorage } from '../../../support';

describe('session history (ADR-0026)', () => {
  it('compares by content, whatever the key order', () => {
    expect(sameContent({ a: 1, b: [2] }, { b: [2], a: 1 })).toBe(true);
    expect(sameContent({ a: 1 }, { a: 1, b: undefined })).toBe(false);
  });

  it('records no step for a change that changes nothing', () => {
    expect(recordChange([], { a: 1 }, { a: 1 }, { label: 'x' })).toEqual([]);
  });

  it('counts a run of date changes as one step, none if it ends where it began', () => {
    const step = { label: 'Date changed', coalesceKey: 'dateTime' };
    const once = recordChange([], 'mon', 'tue', step);
    expect(recordChange(once, 'tue', 'wed', step)).toEqual(once);
    expect(recordChange(once, 'tue', 'mon', step)).toEqual([]);
  });

  it('keeps history true when a toast restores an older delete', async () => {
    const storage = new InMemoryStorage();
    const store = useLoggingSession;
    store.getState().configure(storage);
    store.setState({ draft: undefined, pendingDraft: undefined });
    await store.getState().initialize();
    await store.getState().addExerciseEntry('ex-1' as ExerciseId);
    const block = store.getState().draft!.blocks[0]!;
    await store
      .getState()
      .deleteExerciseEntry(block.id, block.exercises[0]!.id);
    await store.getState().addBlock('Legs', 'straightSets');

    await store.getState().undo(block.exercises[0]!.id);
    const names = () => store.getState().draft!.blocks.map((b) => b.name);
    const count = () => store.getState().draft!.blocks[0]!.exercises.length;
    expect(count()).toBe(1);

    await store.getState().undoLast(); // the toast's restore
    expect(count()).toBe(0);
    expect(names()).toEqual([undefined, 'Legs']);
    await store.getState().undoLast(); // the block
    expect(names()).toEqual([undefined]);
    await store.getState().undoLast(); // the delete
    expect(count()).toBe(1);
  });

  async function freshStore(storage: InMemoryStorage) {
    const store = useLoggingSession;
    store.getState().configure(storage);
    store.setState({ draft: undefined, pendingDraft: undefined });
    await store.getState().initialize();
    return store;
  }

  it('keeps two visits to the date picker as two steps', async () => {
    const store = await freshStore(new InMemoryStorage());
    await store.getState().setSessionDateTime('2026-09-01T10:00:00.000Z');
    store.getState().endHistoryGroup();
    await store.getState().setSessionDateTime('2026-09-02T10:00:00.000Z');

    await store.getState().undoLast();
    expect(store.getState().draft!.dateTime).toBe('2026-09-01T10:00:00.000Z');
    expect(store.getState().history).toHaveLength(1);
  });

  it('keeps an exercise undo that failed, so it can be retried', async () => {
    const storage = new InMemoryStorage();
    const store = await freshStore(storage);
    const before = await store
      .getState()
      .createExercise({ canonicalName: 'Squat' });
    await store
      .getState()
      .renameExerciseWithCollisionCheck(before.id, 'Front squat');
    store.getState().recordExerciseEdit(before);
    const save = vi
      .spyOn(storage, 'saveExercise')
      .mockRejectedValueOnce(new Error('disk full'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await store.getState().undoLast();
    expect(store.getState().history).toHaveLength(1);

    await store.getState().undoLast();
    expect((await storage.getExercise(before.id))?.canonicalName).toBe('Squat');
    expect(store.getState().history).toHaveLength(0);
    save.mockRestore();
  });
});
