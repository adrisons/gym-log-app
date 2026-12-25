import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryStorage } from '../../support';
import {
  CONTRACT_SCENARIOS,
  runOneScenario,
} from '../../contract/storage-adapter-contract';
import {
  SessionCacheStorage,
  withSessionCache,
} from '@/infrastructure/session-cache-storage';
import type { StoragePort } from '@/application/ports/storage-port';
import type { Session } from '@/domain/session';
import type { SessionId } from '@/domain/ids';

const ALL_TIME = {
  from: '2000-01-01T00:00:00.000Z',
  to: '2100-01-01T00:00:00.000Z',
};

function session(id: string, dateTime = '2026-09-10T18:00:00.000Z'): Session {
  return { id: id as SessionId, dateTime, blocks: [], notes: '' };
}

async function listedIds(storage: StoragePort, range = ALL_TIME) {
  return (await storage.listSessions(range)).map((s) => s.id).sort();
}

/** A promise settled by hand, to hold a storage call open. */
function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

describe('SessionCacheStorage (ADR-0032)', () => {
  let inner: InMemoryStorage;
  let cache: SessionCacheStorage;

  beforeEach(async () => {
    inner = new InMemoryStorage();
    await inner.saveSession(session('a'));
    await inner.saveSession(session('b', '2026-01-05T18:00:00.000Z'));
    cache = new SessionCacheStorage(inner);
  });

  // The strictest arrangement: one cache for the whole scenario, already
  // holding the sessions before every step.
  describe('keeps the storage contract', () => {
    // The in-memory fake has no schema check, which these two are about. The
    // real adapters run them in test/e2e/*.contract.spec.ts.
    const scenarios = CONTRACT_SCENARIOS.filter(
      ({ name }) => !/^US4-[13]:/.test(name),
    );
    expect(scenarios).toHaveLength(CONTRACT_SCENARIOS.length - 2);

    it.each(scenarios)('$name', async (scenario) => {
      const cached = new SessionCacheStorage(new InMemoryStorage());
      const outcome = await runOneScenario(scenario, async () => ({
        makeAdapter: async () => {
          await cached.listSessions(ALL_TIME);
          return cached;
        },
      }));
      expect(outcome).toEqual({ passed: true });
    });
  });

  it('reads storage once for every later list, whatever its range', async () => {
    const read = vi.spyOn(inner, 'listSessions');
    expect(await listedIds(cache)).toEqual(['a', 'b']);
    expect(
      await listedIds(cache, { from: '2026-09-01', to: '2026-10-01' }),
    ).toEqual(['a']);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('shares one read between screens that ask at the same time', async () => {
    const read = vi.spyOn(inner, 'listSessions');
    await Promise.all([listedIds(cache), listedIds(cache)]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('includes a saved session and drops a deleted one without reading again', async () => {
    await listedIds(cache);
    const read = vi.spyOn(inner, 'listSessions');
    await cache.saveSession(session('c'));
    await cache.deleteSession('a' as SessionId);
    expect(await listedIds(cache)).toEqual(['b', 'c']);
    expect(read).not.toHaveBeenCalled();
  });

  it('reads again after a bulk change', async () => {
    await listedIds(cache);
    await cache.deleteSessionsBefore('2026-06-01T00:00:00.000Z');
    expect(await listedIds(cache)).toEqual(['a']);
  });

  it('reads again after the folder is reconnected (spec 012 FR-001)', async () => {
    await listedIds(cache);
    await inner.saveSession(session('c'));
    await cache.reconfirmFileSystemAccess();
    expect(await listedIds(cache)).toEqual(['a', 'b', 'c']);
  });

  it('reads again after a failed write, which may have half happened', async () => {
    await listedIds(cache);
    vi.spyOn(inner, 'saveSession').mockRejectedValueOnce(new Error('disk'));
    await expect(cache.saveSession(session('c'))).rejects.toThrow('disk');
    const read = vi.spyOn(inner, 'listSessions');
    await listedIds(cache);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('reads again after overlapping writes, whose order is unknown', async () => {
    await listedIds(cache);
    await Promise.all([
      cache.saveSession(session('c')),
      cache.deleteSession('c' as SessionId),
    ]);
    const read = vi.spyOn(inner, 'listSessions');
    await listedIds(cache);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('does not keep a read that a write overtook', async () => {
    const stale = await inner.listSessions(ALL_TIME);
    const { open, opened } = gate();
    const read = vi
      .spyOn(inner, 'listSessions')
      .mockImplementationOnce(async () => {
        await opened;
        return stale;
      });
    const early = listedIds(cache);
    await vi.waitFor(() => expect(read).toHaveBeenCalled());
    await cache.saveSession(session('c'));
    open();
    await early;
    expect(await listedIds(cache)).toEqual(['a', 'b', 'c']);
  });

  it('does not keep a failed read', async () => {
    vi.spyOn(inner, 'listSessions').mockRejectedValueOnce(new Error('disk'));
    await expect(cache.listSessions(ALL_TIME)).rejects.toThrow('disk');
    expect(await listedIds(cache)).toEqual(['a', 'b']);
  });

  it('keeps nothing while no folder is chosen', async () => {
    vi.spyOn(inner, 'getStorageStatus').mockResolvedValue({
      kind: 'file-system',
      connection: 'connected',
      folderName: undefined,
    } as never);
    const read = vi.spyOn(inner, 'listSessions');
    await listedIds(cache);
    await listedIds(cache);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('opens a single session from storage, never from the copy', async () => {
    await listedIds(cache);
    await inner.saveSession({ ...session('a'), notes: 'changed outside' });
    expect((await cache.getSession('a' as SessionId))?.notes).toBe(
      'changed outside',
    );
  });
});

describe('withSessionCache', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['returns to the foreground', document, 'visibilitychange'],
    ['regains focus', window, 'focus'],
  ])('forgets when the app %s', async (_, target, event) => {
    const inner = new InMemoryStorage();
    const cache = withSessionCache(inner);
    expect(await listedIds(cache)).toEqual([]);
    await inner.saveSession(session('from-outside'));
    expect(await listedIds(cache)).toEqual([]);
    target.dispatchEvent(new Event(event));
    expect(await listedIds(cache)).toEqual(['from-outside']);
  });

  it('forgets when another tab writes', async () => {
    const tabs = new Set<EventTarget>();
    vi.stubGlobal(
      'BroadcastChannel',
      class extends EventTarget {
        constructor() {
          super();
          tabs.add(this);
        }
        postMessage() {
          for (const tab of tabs) {
            if (tab !== this) tab.dispatchEvent(new Event('message'));
          }
        }
      },
    );
    const inner = new InMemoryStorage();
    const thisTab = withSessionCache(inner);
    const otherTab = withSessionCache(inner);
    expect(await listedIds(thisTab)).toEqual([]);
    await otherTab.saveSession(session('other-tab'));
    expect(await listedIds(thisTab)).toEqual(['other-tab']);
  });
});
