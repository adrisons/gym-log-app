/**
 * The alphabetical order of the Exercises screen and the letter each name is
 * filed under (ADR-0024). Spanish collation, so "Ñ" follows "N" and keeps its
 * own letter, while accented vowels file with the plain ones. Names are
 * ordered by that letter first, so each letter stays together even where the
 * collator treats two initials ("O", "Ø") as alike.
 */
const letterCollator = new Intl.Collator('es');
const collator = new Intl.Collator('es', {
  sensitivity: 'base',
  numeric: true,
});

export function sortByExerciseName<T extends { canonicalName: string }>(
  exercises: readonly T[],
): T[] {
  return [...exercises].sort(
    (a, b) =>
      letterCollator.compare(
        exerciseIndexLetter(a.canonicalName),
        exerciseIndexLetter(b.canonicalName),
      ) || collator.compare(a.canonicalName.trim(), b.canonicalName.trim()),
  );
}

/** "A"–"Z" (and "Ñ"), or "#" for a name that does not start with a letter. */
export function exerciseIndexLetter(name: string): string {
  // Destructured by code point, so a letter outside the basic plane is whole.
  const [initial = ''] = name.trim().normalize('NFC');
  const first = initial.toLocaleUpperCase('es');
  if (first === 'Ñ') return first;
  const [base = ''] = first.normalize('NFD');
  return /\p{L}/u.test(base) ? base : '#';
}
