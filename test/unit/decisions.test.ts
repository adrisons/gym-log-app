import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

// Code and docs cite a decision by its number alone, so a number has to name
// exactly one record.

const ROOT = resolve(__dirname, '../..');
const DECISIONS = resolve(ROOT, 'docs/decisions');
const records = readdirSync(DECISIONS);
const numberOf = (file: string) =>
  /^ADR-(\d{4})-[a-z0-9-]+\.md$/.exec(file)?.[1];

function files(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(folder, entry.name);
    return entry.isDirectory() ? files(path) : [path];
  });
}

describe('decision records', () => {
  it('each has its own number', () => {
    const numbers = records.map(numberOf);
    expect(numbers).not.toContain(undefined);
    expect(numbers.filter((n, at) => numbers.indexOf(n) !== at)).toEqual([]);
  });

  it.each(records)('%s is headed by the number in its file name', (file) => {
    const [heading] = readFileSync(resolve(DECISIONS, file), 'utf-8').split(
      '\n',
    );
    expect(heading).toMatch(new RegExp(`^# ADR-${numberOf(file)}: `));
  });

  it('every cited number, and every cited file, exists', () => {
    const numbers = new Set(records.map(numberOf));
    const missing = ['src', 'test', 'docs', 'specs']
      .flatMap((folder) => files(resolve(ROOT, folder)))
      .filter((path) => /\.(md|tsx?|css)$/.test(path))
      .flatMap((path) =>
        [
          ...readFileSync(path, 'utf-8').matchAll(
            /ADR-(\d{4})(-[a-z0-9-]+\.md)?/g,
          ),
        ]
          .filter(([cited, number, slug]) =>
            slug ? !records.includes(cited) : !numbers.has(number),
          )
          .map(([cited]) => `${cited} in ${path.slice(ROOT.length + 1)}`),
      );
    expect(missing).toEqual([]);
  });
});
