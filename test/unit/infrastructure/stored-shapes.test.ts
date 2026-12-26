import { describe, expect, it } from 'vitest';
import { isExpectedAt } from '../../../src/infrastructure/file-system/stored-shapes';

/** What versions 1 to 6 wrote must never be taken for a damaged file. */
describe('files of every schema version are readable (spec 014 FR-007)', () => {
  const workout = (load: unknown, block: object = {}, ids = false) => ({
    id: 'w',
    dateTime: '2026-01-01T10:00:00.000Z',
    notes: '',
    blocks: [
      {
        ...(ids && { id: 'b' }),
        type: 'straightSets',
        ...block,
        exercises: [
          {
            ...(ids && { id: 'e' }),
            exerciseId: 'x',
            notes: '',
            sets: [
              {
                ...(ids && { id: 's' }),
                volume: { kind: 'reps', count: 5 },
                load,
                setKind: 'working',
                completed: true,
              },
            ],
          },
        ],
      },
    ],
  });
  const band = { kind: 'band', label: 'red' };
  const weight = { kind: 'weight', value: 100, unit: 'kg' };
  const v1 = {
    id: 'x',
    canonicalName: 'Squat',
    aliases: [],
    defaultLoadType: 'band',
  };
  const v2 = { ...v1, defaultVolumeKind: 'reps', trackEffort: false };

  it.each([
    ['v1 catalogue', 'exercises.json', [v1]],
    ['v2-v4 catalogue', 'exercises.json', [v2]],
    ['v5 catalogue', 'exercises.json', [{ ...v2, defaultLoadType: 'weight' }]],
    ['v1-v4 workout', 'sessions/w.json', workout(band)],
    ['v3 workout', 'sessions/w.json', workout(weight, { rounds: 3 })],
    ['v6 workout', 'sessions/w.json', { ...workout(weight), name: 'Legs' }],
    ['v1-v4 draft', 'draft.json', workout(band, {}, true)],
    ['v6 draft', 'draft.json', workout(weight, { name: 'A' }, true)],
  ])('%s', (_name, path, content) => {
    expect(isExpectedAt(path, content)).toBe(true);
  });
});

describe('what no version wrote is damaged (spec 014 FR-007)', () => {
  const withSet = (load: string, entry = '"exerciseId":"x",') =>
    JSON.parse(
      `{"id":"w","dateTime":"2026-01-01T10:00:00.000Z","blocks":[{"exercises":[{${entry}"sets":[{"load":${load}}]}]}]}`,
    ) as unknown;
  const usable = (content: unknown) => isExpectedAt('sessions/w.json', content);

  it('a weight with no finite number or no known unit', () => {
    expect(usable(withSet('{"kind":"weight","value":5,"unit":"kg"}'))).toBe(
      true,
    );
    expect(usable(withSet('{"kind":"weight","value":1e999,"unit":"kg"}'))).toBe(
      false,
    );
    expect(usable(withSet('{"kind":"weight","value":5}'))).toBe(false);
  });

  it('a duration that is not a finite number', () => {
    const lasting = (durationSeconds: number) => ({
      ...(withSet('{"kind":"none"}') as object),
      durationSeconds,
    });
    expect(usable(lasting(60))).toBe(true);
    expect(usable(lasting(Infinity))).toBe(false);
  });

  it('an entry that names no exercise', () => {
    expect(usable(withSet('{"kind":"none"}', ''))).toBe(false);
  });

  it('a preference the app does not have', () => {
    const settings = (day: string) =>
      isExpectedAt('settings.json', { firstDayOfWeek: day });
    expect(settings('sunday')).toBe(true);
    expect(settings('tuesday')).toBe(false);
  });
});
