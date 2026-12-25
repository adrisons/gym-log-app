import { test, expect } from './fixtures/fresh-browser-test';
import { RECOVERY_SCENARIOS } from '../contract/folder-recovery-scenarios';

// spec 011: the folder adapter against a damaged, full or missing folder.
// One browser per scenario, for the reasons in
// `file-system-adapter.contract.spec.ts`.
for (const scenario of RECOVERY_SCENARIOS) {
  test(`Folder recovery: ${scenario.name}`, async ({ page, browserName }) => {
    test.setTimeout(90_000);
    test.skip(
      browserName !== 'chromium',
      'File System Access is chromium-only.',
    );
    await page.goto('/test/e2e/fixtures/storage-harness.html');
    const outcome = await page.evaluate(
      (name) => window.__runRecoveryScenario(name),
      scenario.name,
    );
    expect(outcome.passed, outcome.passed ? '' : outcome.error).toBe(true);
  });
}
