/** Whether each item has an id no other one has. The form finds what to edit
 * by it, and an import would keep only the last of two records. */
export function haveUniqueIds(items: readonly { id?: unknown }[]): boolean {
  const ids = items.map((item) => item.id);
  return (
    ids.every((id) => typeof id === 'string' && id !== '') &&
    new Set(ids).size === ids.length
  );
}

interface DraftBlocks {
  id?: unknown;
  exercises: { id?: unknown; sets: { id?: unknown }[] }[];
}

/** A draft also gives each block, entry and set an id of its own. */
export function haveUniqueDraftIds(blocks: readonly DraftBlocks[]): boolean {
  const entries = blocks.flatMap((block) => block.exercises);
  return (
    haveUniqueIds(blocks) &&
    haveUniqueIds(entries) &&
    entries.every((entry) => haveUniqueIds(entry.sets))
  );
}
