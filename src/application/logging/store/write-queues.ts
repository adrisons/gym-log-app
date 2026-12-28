/**
 * Two independent queues, not one shared queue for every storage
 * operation: draft writes/reads (`enqueueDraftOp`) and catalogue
 * writes/reads (`enqueueCatalogueOp`) are unrelated most of
 * the time (an `addSet` commit has no reason to wait on an unrelated
 * `createExercise`'s call, or on `initialize()`'s `listExercises` read),
 * and forcing them through one shared queue serializes them anyway —
 * this deadlocked in exactly the case a test caught: `initialize()`'s
 * (queued) catalogue read left gated mid-flight, with a concurrent
 * `addSet`'s own draft write stuck behind it on the same shared queue,
 * each awaiting the other. `enqueueOnBoth` (below) is the one place
 * that deliberately joins both queues, for the two operations that
 * genuinely touch both slices at once.
 *
 * Each queue is kept *always-settled* (the trailing `.then(ok, ok)`
 * below): if a queue instead held the last operation's own promise, one
 * rejected operation would leave every later queued call — including a
 * future `initialize()` — permanently awaiting a rejected promise.
 * The caller-facing promise `enqueue*` returns
 * still rejects normally.
 */
export function createWriteQueues() {
  let pendingDraftOp: Promise<void> = Promise.resolve();
  let pendingCatalogueOp: Promise<void> = Promise.resolve();
  function enqueueDraftOp<T>(operation: () => Promise<T>): Promise<T> {
    const attempt = pendingDraftOp.then(operation, operation);
    pendingDraftOp = attempt.then(
      () => undefined,
      () => undefined,
    );
    return attempt;
  }
  function enqueueCatalogueOp<T>(operation: () => Promise<T>): Promise<T> {
    const attempt = pendingCatalogueOp.then(operation, operation);
    pendingCatalogueOp = attempt.then(
      () => undefined,
      () => undefined,
    );
    return attempt;
  }
  // `mergeExercises`/`deleteExerciseCascade` rewrite the draft *and* the
  // catalogue in one call (contracts/storage-port-extension.md §1) — this
  // joins both queues instead of picking one, so a draft write queued
  // behind it still waits for it, and so does a catalogue write, without
  // making either queue wait on the *other's* unrelated backlog the way a
  // single shared queue would.
  function enqueueOnBoth<T>(operation: () => Promise<T>): Promise<T> {
    const gate = Promise.all([pendingDraftOp, pendingCatalogueOp]).then(
      () => undefined,
      () => undefined,
    );
    const attempt = gate.then(operation, operation);
    const settled = attempt.then(
      () => undefined,
      () => undefined,
    );
    pendingDraftOp = settled;
    pendingCatalogueOp = settled;
    return attempt;
  }
  return { enqueueDraftOp, enqueueCatalogueOp, enqueueOnBoth };
}
