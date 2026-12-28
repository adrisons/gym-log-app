import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DELETE_UNDO_MS,
  useDeletedWorkouts,
} from '@/application/diary/deleted-workouts-store';
import { createSession } from '@/domain/session';
import type { SessionId } from '@/domain/ids';
import { InMemoryStorage } from '../../../support';

const session = (id: string) =>
  createSession({
    id: id as SessionId,
    dateTime: '2026-09-11T10:00:00.000Z',
    notes: '',
    blocks: [],
  });
const one = session('s1');
const two = session('s2');
const store = () => useDeletedWorkouts.getState();

async function stored(...sessions: ReturnType<typeof session>[]) {
  const storage = new InMemoryStorage();
  for (const each of sessions) await storage.saveSession(each);
  return storage;
}

describe('deleted workouts (spec 022 FR-001/003/004)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('deletes at once and offers to undo for 5 seconds after it has finished', async () => {
    const storage = await stored(one);
    let finish = () => {};
    vi.spyOn(storage, 'deleteSession').mockReturnValueOnce(
      new Promise<void>((resolve) => (finish = resolve)),
    );

    const removing = store().remove(storage, [one]);
    expect(store().hidden.get(one.id)).toBe('deleting');
    vi.advanceTimersByTime(DELETE_UNDO_MS * 2);
    finish();
    await removing;

    vi.advanceTimersByTime(DELETE_UNDO_MS - 1);
    expect(store().batches).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(store().batches).toHaveLength(0);
    expect(store().hidden.get(one.id)).toBe('deleted');
  });

  it('shows and no longer offers what it couldn’t delete', async () => {
    const storage = await stored(one, two);
    vi.spyOn(storage, 'deleteSession').mockRejectedValueOnce(new Error('no'));

    const { failures } = await store().remove(storage, [one, two]);

    expect(failures).toEqual([one]);
    expect(store().batches).toMatchObject([{ count: 1 }]);
    expect(store().hidden.has(one.id)).toBe(false);
    expect(store().hidden.get(two.id)).toBe('deleted');
  });

  it('writes the workouts back on undo, even one asked before the delete finished', async () => {
    const storage = await stored(one);
    void store().remove(storage, [one]);

    await store().undo(store().batches[0]!.batchId);

    expect(await storage.getSession(one.id)).toEqual(one);
    expect(store().hidden.size).toBe(0);
    expect(store().restores).toBe(1);
    expect(store().batches).toHaveLength(0);
  });

  it('keeps what an undo couldn’t write, and writes only that on retry', async () => {
    const storage = await stored(one, two);
    await store().remove(storage, [one, two]);
    const save = vi
      .spyOn(storage, 'saveSession')
      .mockRejectedValueOnce(new Error('full'));

    await store().undo(store().batches[0]!.batchId);
    expect(store().notRestored).toEqual([one]);
    expect(store().hidden.has(one.id)).toBe(true);
    expect(store().hidden.has(two.id)).toBe(false);

    save.mockRejectedValueOnce(new Error('still full'));
    await store().retryRestore(storage);
    expect(store().notRestored).toEqual([one]);

    save.mockClear();
    await store().retryRestore(storage);
    expect(save).toHaveBeenCalledExactlyOnceWith(one, null);
    expect(store().notRestored).toEqual([]);
    expect(store().hidden.size).toBe(0);
    expect(await storage.getSession(one.id)).toEqual(one);
  });

  it('doesn’t call missing a workout that was never deleted', async () => {
    const storage = await stored(one);
    vi.spyOn(storage, 'deleteSession').mockRejectedValueOnce(new Error('no'));
    vi.spyOn(storage, 'saveSession').mockRejectedValueOnce(new Error('no'));
    void store().remove(storage, [one]);

    await store().undo(store().batches[0]!.batchId);

    expect(store().notRestored).toEqual([]);
    expect(store().hidden.size).toBe(0);
  });

  it('forgets a finished deletion once read again, not one still running', async () => {
    const storage = await stored(one, two);
    await store().remove(storage, [one]);
    vi.spyOn(storage, 'deleteSession').mockReturnValueOnce(
      new Promise<void>(() => {}),
    );
    void store().remove(storage, [two]);

    expect(store().deletedIds()).toEqual([one.id]);
    store().forget([one.id, two.id]);

    expect([...store().hidden.keys()]).toEqual([two.id]);
  });

  it('leaves alone, and counts, what another window stored or deleted since (spec 023)', async () => {
    const storage = await stored(one, two);
    await storage.deleteSession(two.id); // Already gone when deleted here.
    await store().remove(storage, [one, two]);
    const newer = { ...one, name: 'Saved elsewhere' };
    await storage.saveSession(newer);

    await store().undo(store().batches[0]!.batchId);

    expect(await storage.getSession(one.id)).toEqual(newer);
    expect(await storage.getSession(two.id)).toBeUndefined();
    expect(store().superseded).toBe(2);
    expect(store().notRestored).toEqual([]);
    store().dismissSuperseded();
    expect(store().superseded).toBe(0);
  });

  it('never writes over a workout saved elsewhere when retrying an undo (spec 023)', async () => {
    const storage = await stored(one);
    await store().remove(storage, [one]);
    vi.spyOn(storage, 'saveSession').mockRejectedValueOnce(new Error('full'));
    await store().undo(store().batches[0]!.batchId);
    const newer = { ...one, name: 'Saved elsewhere' };
    await storage.saveSession(newer);

    await store().retryRestore(storage);

    expect(await storage.getSession(one.id)).toEqual(newer);
    expect(store().notRestored).toEqual([]);
    expect(store().superseded).toBe(1);
  });
});
