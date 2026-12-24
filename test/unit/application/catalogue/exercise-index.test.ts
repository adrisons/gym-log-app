import { describe, expect, it } from 'vitest';
import {
  exerciseIndexLetter,
  sortByExerciseName,
} from '@/application/catalogue/exercise-index';

describe('exercise index (ADR-0024)', () => {
  it('orders by name, ignoring case and accents, with Ñ after N', () => {
    const names = ['Ñandú walk', 'press', 'Órbita', 'Nordic curl', 'Ab wheel'];
    expect(
      sortByExerciseName(names.map((canonicalName) => ({ canonicalName }))).map(
        (e) => e.canonicalName,
      ),
    ).toEqual(['Ab wheel', 'Nordic curl', 'Ñandú walk', 'Órbita', 'press']);
  });

  it('keeps every letter together, whatever the collator thinks alike', () => {
    const names = ['Overhead press', 'Øresund row', '21s curl', 'Oasis press'];
    const sorted = sortByExerciseName(
      names.map((canonicalName) => ({ canonicalName })),
    ).map((e) => e.canonicalName);
    expect(sorted).toEqual([
      '21s curl',
      'Oasis press',
      'Overhead press',
      'Øresund row',
    ]);
  });

  it('files each name under its initial', () => {
    expect(exerciseIndexLetter('back squat')).toBe('B');
    expect(exerciseIndexLetter(' Órbita')).toBe('O');
    expect(exerciseIndexLetter('Ñandú walk')).toBe('Ñ');
    expect(exerciseIndexLetter('21s curl')).toBe('#');
    expect(exerciseIndexLetter('𝐀b wheel')).toBe('𝐀');
    expect(exerciseIndexLetter('')).toBe('#');
  });
});
