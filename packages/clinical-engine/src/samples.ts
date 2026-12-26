export interface OrderedTestSampleSpec {
  testId: string;
  testCode: string;
  sampleType: string;
  tubeColor: string;
}

export interface ConsolidatedTube {
  sampleType: string;
  tubeColor: string;
  testIds: string[];
  testCodes: string[];
}

/**
 * Smart Tube Consolidation: merges multiple ordered tests that share the exact same
 * specimen type and tube additive into a single labeled specimen tube (minimizing patient venipuncture).
 */
export function consolidateSpecimenTubes(tests: OrderedTestSampleSpec[]): ConsolidatedTube[] {
  const map = new Map<string, ConsolidatedTube>();

  for (const t of tests) {
    const key = `${t.sampleType}::${t.tubeColor}`;
    const existing = map.get(key);
    if (existing) {
      existing.testIds.push(t.testId);
      existing.testCodes.push(t.testCode);
    } else {
      map.set(key, {
        sampleType: t.sampleType,
        tubeColor: t.tubeColor,
        testIds: [t.testId],
        testCodes: [t.testCode],
      });
    }
  }

  return Array.from(map.values());
}
