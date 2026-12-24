import { describe, expect, it } from 'vitest';
import {
  recordChange,
  sameContent,
} from '@/application/logging/session-history';
import { useLoggingSession } from '@/application/logging/logging-store';
import type { ExerciseId } from '@/domain/ids';
import { InMemoryStorage } from '../../../support';

describe('session history (ADR-0024)', () => {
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
});
