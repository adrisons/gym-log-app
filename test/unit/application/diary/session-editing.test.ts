import { describe, expect, it } from 'vitest';
import {
  sessionToEditable,
  editableToSession,
  withSessionName,
} from '@/application/diary/session-editing';
import { createSession } from '@/domain/session';
import { createBlock } from '@/domain/block';
import type { SessionId, ExerciseId } from '@/domain/ids';

describe('sessionToEditable/editableToSession round-trip a Block.name', () => {
  it('carries a name (or its absence) through sessionToEditable and back via editableToSession unchanged', () => {
    const exerciseId = 'ex-1' as ExerciseId;
    const original = createSession({
      id: 'session-1' as SessionId,
      dateTime: '2026-09-11T18:00:00.000Z',
      notes: '',
      blocks: [
        createBlock({ type: 'circuit', name: 'Circuit A', exercises: [] }),
        createBlock({
          type: 'straightSets',
          exercises: [{ exerciseId, notes: '', sets: [] }],
        }),
      ],
    });

    const editable = sessionToEditable(original);
    expect(editable.blocks[0]?.name).toBe('Circuit A');
    expect(editable.blocks[1]?.name).toBeUndefined();

    const roundTripped = editableToSession(editable, original);
    expect(roundTripped.blocks[0]?.name).toBe('Circuit A');
    expect(roundTripped.blocks[1]).not.toHaveProperty('name');
  });
});

describe('Fields no screen edits (spec 021 FR-010)', () => {
  it('are kept through an edit', () => {
    const imported = createSession({
      id: 'session-1' as SessionId,
      dateTime: '2026-09-11T18:00:00.000Z',
      name: 'Push day',
      notes: 'Slept well',
      overallFeeling: 4,
      durationSeconds: 3600,
      blocks: [],
    });
    expect(editableToSession(sessionToEditable(imported), imported)).toEqual(
      imported,
    );

    const unnamed = editableToSession(
      withSessionName(sessionToEditable(imported), ''),
      imported,
    );
    expect(unnamed).not.toHaveProperty('name');
    expect(unnamed.durationSeconds).toBe(3600);
  });
});

describe('Session.name (ADR-0018)', () => {
  const base = createSession({
    id: 'session-1' as SessionId,
    dateTime: '2026-09-11T18:00:00.000Z',
    notes: '',
    blocks: [],
  });

  it('round-trips a name through sessionToEditable/editableToSession, and leaves an unnamed session unnamed', () => {
    const named = { ...base, name: 'Push day' };
    expect(sessionToEditable(named).name).toBe('Push day');
    expect(editableToSession(sessionToEditable(named), named).name).toBe(
      'Push day',
    );
    expect(editableToSession(sessionToEditable(base), base)).not.toHaveProperty(
      'name',
    );
  });

  it('withSessionName trims the name, and clears it for a blank or undefined one', () => {
    const editable = sessionToEditable(base);
    const named = withSessionName(editable, '  Leg day  ');
    expect(named.name).toBe('Leg day');
    expect(withSessionName(named, '   ')).not.toHaveProperty('name');
    expect(withSessionName(named, undefined)).not.toHaveProperty('name');
  });
});
