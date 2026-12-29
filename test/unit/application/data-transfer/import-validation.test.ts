import { describe, expect, it } from 'vitest';
import { parseAndValidateExportFile } from '../../../../src/application/data-transfer/import-validation';
import { EXPORT_FORMAT } from '../../../../src/application/data-transfer/export-file';
import { CURRENT_SCHEMA_VERSION } from '../../../../src/application/schema-migration';

function validFileJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    format: EXPORT_FORMAT,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: '2026-09-15T00:00:00.000Z',
    sessions: [],
    exerciseCatalogue: [],
    ...overrides,
  });
}

describe('parseAndValidateExportFile (spec 006 FR-013/014)', () => {
  it('accepts a well-formed, same-version export', () => {
    const result = parseAndValidateExportFile(validFileJson());
    expect(result.ok).toBe(true);
  });

  it('rejects unparseable JSON with a clear message, never throwing', () => {
    const result = parseAndValidateExportFile('{not json');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message.length).toBeGreaterThan(0);
  });

  it('rejects a file with the wrong or missing format discriminant', () => {
    const result = parseAndValidateExportFile(
      validFileJson({ format: 'some-other-app-export' }),
    );
    expect(result.ok).toBe(false);
  });

  it('rejects a structurally invalid same-version file (missing sessions array)', () => {
    const result = parseAndValidateExportFile(
      validFileJson({ sessions: undefined }),
    );
    expect(result.ok).toBe(false);
  });

  it('rejects a schemaVersion newer than this app understands (FR-013), with a clear actionable message', () => {
    const result = parseAndValidateExportFile(
      validFileJson({ schemaVersion: CURRENT_SCHEMA_VERSION + 1 }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message.toLowerCase()).toContain('newer');
    }
  });

  it('accepts an older schemaVersion (migration happens later, not here)', () => {
    const result = parseAndValidateExportFile(
      validFileJson({ schemaVersion: 1 }),
    );
    expect(result.ok).toBe(true);
  });

  it.each([
    [{ name: 'Legs', color: 'blue' }, true],
    [undefined, true],
    [{ name: '  ', color: 'blue' }, false],
    [{ name: 'x'.repeat(31), color: 'blue' }, false],
    [{ name: 'Legs', color: 'yellow' }, false],
    ['Legs', false],
  ])('checks an exercise category: %j (spec 016 FR-008)', (category, ok) => {
    const result = parseAndValidateExportFile(
      validFileJson({
        // As an older version exported it, with what is no longer read.
        schemaVersion: 7,
        exerciseCatalogue: [
          {
            id: 'ex-1',
            canonicalName: 'Squat',
            aliases: [],
            movementPattern: 'squat',
            category,
            defaultLoadType: 'weight',
            defaultVolumeKind: 'reps',
            trackEffort: false,
            unilateral: false,
            discipline: 'Strength',
          },
        ],
      }),
    );
    expect(result.ok).toBe(ok);
  });

  it('rejects a JSON array (not a plain object) at the top level', () => {
    const result = parseAndValidateExportFile('[1,2,3]');
    expect(result.ok).toBe(false);
  });

  it('rejects a session whose blocks are structurally empty objects instead of real Blocks (Copilot review, PR #31)', () => {
    const result = parseAndValidateExportFile(
      validFileJson({
        sessions: [
          {
            id: 'sess-1',
            dateTime: '2026-09-10T00:00:00.000Z',
            notes: '',
            blocks: [{}],
          },
        ],
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('session data');
  });

  it('rejects a session missing required top-level fields', () => {
    const result = parseAndValidateExportFile(
      validFileJson({ sessions: [{}] }),
    );
    expect(result.ok).toBe(false);
  });

  it('rejects a Block with an unrecognized type', () => {
    const result = parseAndValidateExportFile(
      validFileJson({
        sessions: [
          {
            id: 'sess-1',
            dateTime: '2026-09-10T00:00:00.000Z',
            notes: '',
            blocks: [{ type: 'not-a-real-type', exercises: [] }],
          },
        ],
      }),
    );
    expect(result.ok).toBe(false);
  });

  it('rejects an ExerciseEntry whose sets are malformed (bad load kind)', () => {
    const result = parseAndValidateExportFile(
      validFileJson({
        sessions: [
          {
            id: 'sess-1',
            dateTime: '2026-09-10T00:00:00.000Z',
            notes: '',
            blocks: [
              {
                type: 'straightSets',
                exercises: [
                  {
                    exerciseId: 'ex-1',
                    notes: '',
                    sets: [
                      {
                        load: { kind: 'not-a-real-kind' },
                        completed: true,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    );
    expect(result.ok).toBe(false);
  });

  it('accepts a well-formed session with a full straightSets block, matching the shape buildExportFile produces', () => {
    const result = parseAndValidateExportFile(
      validFileJson({
        sessions: [
          {
            id: 'sess-1',
            dateTime: '2026-09-10T00:00:00.000Z',
            notes: '',
            blocks: [
              {
                type: 'straightSets',
                exercises: [
                  {
                    exerciseId: 'ex-1',
                    exerciseName: 'Back squat',
                    notes: '',
                    sets: [
                      {
                        load: { kind: 'weight', value: 100, unit: 'kg' },
                        volume: { kind: 'reps', count: 5 },
                        completed: true,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
  });

  it('rejects an Exercise catalogue entry missing required fields', () => {
    const result = parseAndValidateExportFile(
      validFileJson({ exerciseCatalogue: [{ id: 'ex-1' }] }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('exercise catalogue');
  });

  it('accepts an older-schema Exercise legitimately missing defaultVolumeKind/trackEffort (FR-012)', () => {
    const result = parseAndValidateExportFile(
      validFileJson({
        schemaVersion: 1,
        exerciseCatalogue: [
          {
            id: 'ex-legacy',
            canonicalName: 'Legacy squat',
            aliases: [],
            defaultLoadType: 'weight',
            unilateral: false,
            discipline: 'Strength',
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
  });

  it('rejects an Exercise whose trackEffort is present but the wrong type', () => {
    const result = parseAndValidateExportFile(
      validFileJson({
        exerciseCatalogue: [
          {
            id: 'ex-1',
            canonicalName: 'Back squat',
            aliases: [],
            defaultLoadType: 'weight',
            defaultVolumeKind: 'reps',
            trackEffort: 'no',
            unilateral: false,
            discipline: 'Strength',
          },
        ],
      }),
    );
    expect(result.ok).toBe(false);
  });

  it('ignores an unrecognized top-level field (e.g. a pre-v5 export’s leftover bandLabels)', () => {
    const result = parseAndValidateExportFile(
      validFileJson({ bandLabels: ['Red', 'Blue'] }),
    );
    expect(result.ok).toBe(true);
  });

  it('accepts a legacy Set.load of kind "band" structurally (ADR-0016) — apply-import.ts migrates it to freeText, this layer does not reject it', () => {
    const result = parseAndValidateExportFile(
      validFileJson({
        sessions: [
          {
            id: 'sess-1',
            dateTime: '2026-01-01T00:00:00.000Z',
            notes: '',
            blocks: [
              {
                type: 'straightSets',
                exercises: [
                  {
                    exerciseId: 'ex-1',
                    notes: '',
                    sets: [
                      {
                        load: { kind: 'band', label: 'Red' },
                        completed: true,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
  });

  it('rejects malformed settings (bad theme enum)', () => {
    const result = parseAndValidateExportFile(
      validFileJson({
        settings: {
          defaultUnit: 'kg',
          theme: 'ultraviolet',
          firstDayOfWeek: 'monday',
          quickIncrements: { durationSeconds: 30, distanceMetres: 100 },
        },
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('settings');
  });

  it('accepts well-formed settings', () => {
    const result = parseAndValidateExportFile(
      validFileJson({
        settings: {
          defaultUnit: 'lb',
          theme: 'dark',
          firstDayOfWeek: 'sunday',
          quickIncrements: { durationSeconds: 15, distanceMetres: 50 },
        },
      }),
    );
    expect(result.ok).toBe(true);
  });

  it('rejects a malformed in-progress loggingDraft', () => {
    const result = parseAndValidateExportFile(
      validFileJson({ loggingDraft: { id: 'draft-1' } }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('in-progress entry');
  });

  it('accepts a well-formed loggingDraft', () => {
    const result = parseAndValidateExportFile(
      validFileJson({
        loggingDraft: {
          id: 'draft-1',
          dateTime: '2026-09-10T00:00:00.000Z',
          notes: '',
          blocks: [],
        },
      }),
    );
    expect(result.ok).toBe(true);
  });

  it('accepts a session with or without a name, and rejects a non-string name (ADR-0018)', () => {
    const session = (extra: Record<string, unknown>) => ({
      id: 's1',
      dateTime: '2026-09-11T10:00:00.000Z',
      notes: '',
      blocks: [],
      ...extra,
    });
    expect(
      parseAndValidateExportFile(
        validFileJson({ sessions: [session({ name: 'Push day' })] }),
      ).ok,
    ).toBe(true);
    expect(
      parseAndValidateExportFile(validFileJson({ sessions: [session({})] })).ok,
    ).toBe(true);
    expect(
      parseAndValidateExportFile(
        validFileJson({ sessions: [session({ name: 42 })] }),
      ).ok,
    ).toBe(false);
  });
});

describe('values an import would not survive (spec 014 FR-008)', () => {
  const set = (extra: Record<string, unknown> = {}) => ({
    load: { kind: 'weight', value: 60, unit: 'kg' },
    volume: { kind: 'reps', count: 5 },
    completed: true,
    ...extra,
  });
  const session = (
    extra: Record<string, unknown> = {},
    setExtra: Record<string, unknown> = {},
  ) => ({
    id: '3f0c1a52-7f0e-4f43-9d2c-0a6f3f0f5b11',
    dateTime: '2026-01-01T00:00:00.000Z',
    notes: '',
    blocks: [
      {
        type: 'straightSets',
        exercises: [{ exerciseId: 'ex-1', notes: '', sets: [set(setExtra)] }],
      },
    ],
    ...extra,
  });
  const accepts = (overrides: Record<string, unknown>) =>
    parseAndValidateExportFile(validFileJson(overrides)).ok;

  it('accepts the session these cases are built from', () => {
    expect(accepts({ sessions: [session()] })).toBe(true);
  });

  it.each(['', '2026/01/01', '../settings', '..', 'a\\b', 'x'.repeat(200)])(
    'rejects %j as an id',
    (id) => {
      expect(accepts({ sessions: [session({ id })] })).toBe(false);
    },
  );

  it.each([
    ['a date that is not one', { dateTime: 'yesterday' }, {}],
    [
      'a weight that is not a number',
      {},
      { load: { kind: 'weight', value: '60', unit: 'kg' } },
    ],
    ['a weight with no unit', {}, { load: { kind: 'weight', value: 60 } }],
    ['a free text load with no text', {}, { load: { kind: 'freeText' } }],
    ['zero reps', {}, { volume: { kind: 'reps', count: 0 } }],
    ['half a rep', {}, { volume: { kind: 'reps', count: 1.5 } }],
    ['a distance with no metres', {}, { volume: { kind: 'distance' } }],
    ['a set effort out of scale', {}, { effort: 0 }],
  ])('rejects %s', (_name, extra, setExtra) => {
    expect(accepts({ sessions: [session(extra, setExtra)] })).toBe(false);
  });

  it('accepts a file from before v9, with a feeling, a duration and a warm-up set (spec 025 FR-004)', () => {
    expect(
      accepts({
        sessions: [
          session(
            { overallFeeling: 4, durationSeconds: 3600 },
            { setKind: 'warmUp' },
          ),
        ],
      }),
    ).toBe(true);
  });

  it('rejects a number too big to be one', () => {
    const json = validFileJson({ sessions: [session()] }).replace(
      '"value":60',
      '"value":1e999',
    );
    expect(json).toContain('1e999');
    expect(parseAndValidateExportFile(json).ok).toBe(false);
  });

  it('checks the blocks of the in-progress draft too', () => {
    const draft = (blocks: unknown[]) => ({
      id: 'draft-1',
      dateTime: '2026-01-01T00:00:00.000Z',
      lastEditedAt: '2026-01-01T00:00:00.000Z',
      notes: '',
      blocks,
    });
    const block = {
      id: 'block-1',
      type: 'straightSets',
      exercises: [
        {
          id: 'entry-1',
          exerciseId: 'ex-1',
          notes: '',
          sets: [set({ id: 's' })],
        },
      ],
    };
    expect(accepts({ loggingDraft: draft([block]) })).toBe(true);
    expect(accepts({ loggingDraft: draft([{}]) })).toBe(false);
    expect(accepts({ loggingDraft: draft([block, block]) })).toBe(false);
    expect(
      accepts({ loggingDraft: draft([block, { ...block, id: 'block-2' }]) }),
    ).toBe(false); // The same entry twice.
    expect(
      accepts({ loggingDraft: draft([{ ...block, id: undefined }]) }),
    ).toBe(false);
  });
});

it('rejects two records with the same id, since one would be lost (spec 014 FR-008)', () => {
  const session = {
    id: 'sess-1',
    dateTime: '2026-09-10T00:00:00.000Z',
    notes: '',
    blocks: [],
  };
  const exercise = {
    id: 'ex-1',
    canonicalName: 'Row',
    aliases: [],
    defaultLoadType: 'weight',
    unilateral: false,
    discipline: 'Strength',
  };
  const accepts = (overrides: Record<string, unknown>) =>
    parseAndValidateExportFile(validFileJson(overrides)).ok;
  expect(accepts({ sessions: [session], exerciseCatalogue: [exercise] })).toBe(
    true,
  );
  expect(accepts({ sessions: [session, session] })).toBe(false);
  expect(accepts({ exerciseCatalogue: [exercise, exercise] })).toBe(false);
});

describe('what an import stores (spec 014 FR-008)', () => {
  const session = (overrides: Record<string, unknown>) => ({
    id: 'sess-1',
    dateTime: '2026-09-10T00:00:00.000Z',
    notes: '',
    blocks: [],
    ...overrides,
  });
  const read = (overrides: Record<string, unknown>) =>
    parseAndValidateExportFile(
      validFileJson({ sessions: [session(overrides)] }),
    );

  it.each([
    ['2026-09-10T02:00:00+02:00', '2026-09-10T00:00:00.000Z'],
    ['2026-09-10T00:00:00Z', '2026-09-10T00:00:00.000Z'],
  ])('stores %s in the one form dates are compared in', (given, stored) => {
    const result = read({ dateTime: given });
    expect(result.ok && result.file.sessions[0]!.dateTime).toBe(stored);
  });

  it.each(['2026-02-31T12:00:00.000Z', '31 Feb 2026', '2026-13-01'])(
    'rejects %s, which would become another day',
    (dateTime) => {
      expect(read({ dateTime }).ok).toBe(false);
    },
  );

  it.each(['con', 'NUL', 'com1.old'])('rejects %s, a device name', (id) => {
    expect(read({ id }).ok).toBe(false);
  });

  it('rejects a date too far away to compare', () => {
    expect(read({ dateTime: '+012026-01-01T00:00:00.000Z' }).ok).toBe(false);
  });

  it('rejects two ids that some folders take for the same file', () => {
    const sessions = [session({}), session({ id: 'SESS-1' })];
    expect(parseAndValidateExportFile(validFileJson({ sessions })).ok).toBe(
      false,
    );
  });

  it('accepts the ids earlier versions imported', () => {
    expect(read({ id: 'Push.day' }).ok).toBe(true);
    const exercises = [
      { exerciseId: 'bench press (old)', notes: '', sets: [] },
    ];
    expect(read({ blocks: [{ type: 'straightSets', exercises }] }).ok).toBe(
      true,
    );
  });

  it('rejects a set with neither a volume nor a load', () => {
    const withLoad = (load: unknown) =>
      read({
        blocks: [
          {
            type: 'straightSets',
            exercises: [
              {
                exerciseId: 'ex-1',
                notes: '',
                sets: [{ load, completed: true }],
              },
            ],
          },
        ],
      }).ok;
    expect(withLoad({ kind: 'bodyweight' })).toBe(true);
    expect(withLoad({ kind: 'none' })).toBe(false);
  });
});

describe('exercise creation date (schema v7, ADR-0038)', () => {
  const withDate = (createdAt: unknown) =>
    validFileJson({
      exerciseCatalogue: [
        {
          id: 'ex-1',
          canonicalName: 'Squat',
          aliases: [],
          defaultLoadType: 'weight',
          unilateral: false,
          discipline: 'Strength',
          createdAt,
        },
      ],
    });

  it('accepts a date or none, and keeps it', () => {
    const dated = parseAndValidateExportFile(
      withDate('2026-12-01T10:00:00.000Z'),
    );
    expect(dated.ok).toBe(true);
    expect(JSON.stringify(dated)).toContain('2026-12-01T10:00:00.000Z');
    expect(parseAndValidateExportFile(withDate(undefined)).ok).toBe(true);
  });

  it('rejects one that is not a date', () => {
    expect(parseAndValidateExportFile(withDate('yesterday')).ok).toBe(false);
    expect(parseAndValidateExportFile(withDate(5)).ok).toBe(false);
  });
});
