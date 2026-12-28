import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

// logging.css is a list of the files under styles/, and that list is their
// cascade order. A file left out of it would be silently unstyled.

const LOGGING = resolve(__dirname, '../../../../src/presentation/logging');

describe('logging stylesheets', () => {
  const index = readFileSync(resolve(LOGGING, 'logging.css'), 'utf-8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
  const lines = index.split('\n').filter((line) => line.trim() !== '');
  const imported = lines.map(
    (line) => /^@import '\.\/styles\/([a-z-]+\.css)';$/.exec(line)?.[1],
  );

  it('logging.css holds nothing but imports', () => {
    expect(imported).not.toContain(undefined);
  });

  it('imports every file under styles/, each once', () => {
    expect([...imported].sort()).toEqual(
      readdirSync(resolve(LOGGING, 'styles')).sort(),
    );
  });

  it('imports the narrow-phone overrides last, so they win', () => {
    expect(imported.at(-1)).toBe('narrow-phones.css');
  });
});
