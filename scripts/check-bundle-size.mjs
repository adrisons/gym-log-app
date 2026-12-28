/**
 * Fails when the first download grows past its limit (spec 011 FR-012): the
 * gzip size of every script and style the built index.html loads by itself.
 * Screens loaded on demand don't count, nor do the font files, which the
 * browser fetches only for the characters a page uses. Run after `npm run build`.
 */
import console from 'node:console';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { gzipSync } from 'node:zlib';

/** The size when the limit was set, plus a small margin. Raise it on purpose,
 * in the change that needs it (last: ADR-0049). */
const LIMIT_KB = 185;

const html = readFileSync('dist/index.html', 'utf8');
const files = [
  ...html.matchAll(/(?:src|href)="[^"]*?(assets\/[^"]+\.(?:js|css))"/g),
].map((match) => match[1]);
if (!files.some((file) => file.endsWith('.js'))) {
  console.error('No script found in dist/index.html: run `npm run build`.');
  process.exit(1);
}

let total = 0;
for (const file of files) {
  const size = gzipSync(readFileSync(`dist/${file}`)).length / 1000;
  total += size;
  console.log(`${size.toFixed(1).padStart(7)} kB  ${file}`);
}
console.log(`${total.toFixed(1).padStart(7)} kB  first download`);
if (total > LIMIT_KB) {
  console.error(
    `The first download is ${total.toFixed(1)} kB; the limit is ${LIMIT_KB} kB.`,
  );
  process.exit(1);
}
