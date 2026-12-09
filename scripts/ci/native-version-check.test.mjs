import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { evaluateNativeVersionChange } from './native-version-check.mjs';

const cases = JSON.parse(
  fs.readFileSync(new URL('./fixtures/native-version-cases.json', import.meta.url), 'utf8'),
);

describe('native app version change detection', () => {
  for (const [name, scenario] of Object.entries(cases)) {
    it(name, () => {
      const result = evaluateNativeVersionChange(scenario);

      expect(result.passed).toBe(scenario.expectedPassed);
      expect(result.nativeChanges).toEqual(scenario.expectedNativeChanges);
    });
  }
});
