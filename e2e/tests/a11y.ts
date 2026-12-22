import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { expectNoLayoutProblems } from './layout.ts';

/** Fails on axe violations rated serious or critical (spec 14), WCAG 2.2 A/AA rules. */
export async function expectNoSeriousA11yViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  // overflow, letter-by-letter wrapping, cut-off text, touching frames (0.133.7)
  await expectNoLayoutProblems(page);
}
