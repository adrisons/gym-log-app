/**
 * Which preferences were changed, and putting only those on top of others.
 * Needed when a folder is chosen late: the app has been working from the
 * defaults, not from the preferences that folder holds.
 */
import type { Settings } from '../../application/ports/settings';

type Fields = Record<string, unknown>;

const isGroup = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null;

function difference(from: Fields, to: Fields): Fields {
  const changed: Fields = {};
  for (const [key, value] of Object.entries(to)) {
    const before = from[key];
    if (isGroup(value) && isGroup(before)) {
      const inside = difference(before, value);
      if (Object.keys(inside).length > 0) changed[key] = inside;
    } else if (value !== before) {
      changed[key] = value;
    }
  }
  return changed;
}

function merge(below: Fields, above: Fields): Fields {
  const merged = { ...below };
  for (const [key, value] of Object.entries(above)) {
    const under = merged[key];
    merged[key] =
      isGroup(value) && isGroup(under) ? merge(under, value) : value;
  }
  return merged;
}

export class SettingsChanges {
  #last: Settings;
  #changed: Fields = {};

  constructor(start: Settings) {
    this.#last = start;
  }

  add(next: Settings): void {
    const latest = difference({ ...this.#last }, { ...next });
    this.#changed = merge(this.#changed, latest);
    this.#last = next;
  }

  /** `existing` with the changes, or all of them if there is nothing. */
  over(existing: Settings | undefined): Settings {
    if (!existing) return this.#last;
    return merge({ ...existing }, this.#changed) as unknown as Settings;
  }
}
