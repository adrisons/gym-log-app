/**
 * Draws the PNG icons from public/icon.svg (ADR-0046). Run it after changing
 * the artwork and commit the result. The ground stays square everywhere but
 * in the plain icons: a launcher or iOS rounds the others itself.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const svg = readFileSync('public/icon.svg', 'utf8');
const ICONS = [
  { file: 'icon-192.png', size: 192, rounded: true },
  { file: 'icon-512.png', size: 512, rounded: true },
  { file: 'icon-maskable-512.png', size: 512, rounded: false },
  { file: 'apple-touch-icon.png', size: 180, rounded: false },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { file, size, rounded } of ICONS) {
  await page.setViewportSize({ width: size, height: size });
  const art = rounded
    ? svg.replace('id="ground"', 'id="ground" rx="112"')
    : svg;
  await page.setContent(
    `<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${art}`,
  );
  writeFileSync(
    `public/${file}`,
    await page.screenshot({ omitBackground: true }),
  );
}
await browser.close();
