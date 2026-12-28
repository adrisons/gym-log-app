import { describe, expect, it } from 'vitest';
import { createWriteQueues } from '@/application/logging/store/write-queues';

/** An operation that records when it starts and ends when told to. */
function held(log: string[], name: string) {
  let release!: () => void;
  let fail!: (error: Error) => void;
  const done = new Promise<void>((resolve, reject) => {
    release = resolve;
    fail = reject;
  });
  return {
    release,
    fail,
    run: () => {
      log.push(name);
      return done;
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('write queues', () => {
  it('runs the writes of one queue one at a time, in order', async () => {
    const { enqueueDraftOp } = createWriteQueues();
    const log: string[] = [];
    const first = held(log, 'first');
    const second = held(log, 'second');
    void enqueueDraftOp(first.run);
    void enqueueDraftOp(second.run);
    await settle();
    expect(log).toEqual(['first']);

    first.release();
    await settle();
    expect(log).toEqual(['first', 'second']);
  });

  it('does not make the draft wait for the catalogue', async () => {
    const { enqueueDraftOp, enqueueCatalogueOp } = createWriteQueues();
    const log: string[] = [];
    void enqueueCatalogueOp(held(log, 'catalogue').run);
    void enqueueDraftOp(held(log, 'draft').run);
    await settle();
    expect(log).toEqual(['catalogue', 'draft']);
  });

  it('carries on after a write fails, and reports the failure', async () => {
    const { enqueueDraftOp } = createWriteQueues();
    const log: string[] = [];
    const first = held(log, 'first');
    const failed = enqueueDraftOp(first.run);
    void enqueueDraftOp(held(log, 'second').run);
    first.fail(new Error('full'));
    await expect(failed).rejects.toThrow('full');
    await settle();
    expect(log).toEqual(['first', 'second']);
  });

  it('a write on both waits for both, and both wait for it', async () => {
    const queues = createWriteQueues();
    const log: string[] = [];
    const draft = held(log, 'draft');
    const catalogue = held(log, 'catalogue');
    const both = held(log, 'both');
    void queues.enqueueDraftOp(draft.run);
    void queues.enqueueCatalogueOp(catalogue.run);
    void queues.enqueueOnBoth(both.run);
    void queues.enqueueDraftOp(held(log, 'later draft').run);
    void queues.enqueueCatalogueOp(held(log, 'later catalogue').run);

    draft.release();
    await settle();
    expect(log).toEqual(['draft', 'catalogue']);

    catalogue.release();
    await settle();
    expect(log).toEqual(['draft', 'catalogue', 'both']);

    both.release();
    await settle();
    expect(log).toHaveLength(5);
  });
});
