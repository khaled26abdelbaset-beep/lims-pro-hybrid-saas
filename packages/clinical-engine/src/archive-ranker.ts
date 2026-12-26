import { compactSearchKey, normalizeBilingualText, trigramSimilarity } from './normalizer';

export interface ArchiveCandidate {
  visitId: string;
  visitNumber: string;
  patientNameAr: string;
  patientNameEn?: string | null;
  phone: string;
  nationalId?: string | null;
  barcodes: string[];
  testCodes: string[];
  testNamesAr: string[];
  testNamesEn: string[];
  createdAt: Date;
}

export interface RankedArchiveResult<T extends ArchiveCandidate> {
  item: T;
  priorityTier: 1 | 2 | 3;
  priorityLabelAr: string;
  matchReason: string;
  score: number;
}

/**
 * Multi-Tier Priority Search Ranker for Digital Clinical Archive:
 * - Priority 1 (Exact Match): exact visitNumber, barcode, phone, nationalId, or full patient name.
 * - Priority 2 (Prefix & Multi-Filter): starts-with patient name / phone / test code + recency boost.
 * - Priority 3 (Partial / Fuzzy / Test Match): contains / trigram fuzzy / test inside visit.
 */
export function rankArchiveCandidates<T extends ArchiveCandidate>(
  candidates: T[],
  rawQuery?: string,
): RankedArchiveResult<T>[] {
  const query = normalizeBilingualText(rawQuery ?? '');
  const compactQ = compactSearchKey(rawQuery ?? '');

  if (!query) {
    return candidates
      .slice()
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((item) => ({
        item,
        priorityTier: 2 as const,
        priorityLabelAr: 'الأحدث تاريخياً',
        matchReason: 'RECENT_DATE',
        score: item.createdAt.getTime() / 1e13,
      }));
  }

  const results: RankedArchiveResult<T>[] = [];

  for (const item of candidates) {
    const visitNorm = normalizeBilingualText(item.visitNumber);
    const nameArNorm = normalizeBilingualText(item.patientNameAr);
    const nameEnNorm = normalizeBilingualText(item.patientNameEn ?? '');
    const phoneNorm = normalizeBilingualText(item.phone);
    const nidNorm = normalizeBilingualText(item.nationalId ?? '');
    const barcodesNorm = item.barcodes.map(normalizeBilingualText);
    const testCodesCompact = item.testCodes.map(compactSearchKey);
    const testNamesNorm = [...item.testNamesAr, ...item.testNamesEn].map(normalizeBilingualText);

    const recencyBoost = (item.createdAt.getTime() / 1e13) * 0.01;

    // Tier 1: Exact identifiers or exact full name
    if (
      visitNorm === query ||
      barcodesNorm.includes(query) ||
      phoneNorm === query ||
      (nidNorm && nidNorm === query) ||
      nameArNorm === query ||
      (nameEnNorm && nameEnNorm === query)
    ) {
      results.push({
        item,
        priorityTier: 1,
        priorityLabelAr: 'أولوية 1 — تطابق تام',
        matchReason: 'EXACT_MATCH',
        score: 100 + recencyBoost,
      });
      continue;
    }

    // Tier 2: Prefix match on full name, phone, visit number, or exact test abbreviation
    if (
      nameArNorm.startsWith(query) ||
      (nameEnNorm && nameEnNorm.startsWith(query)) ||
      phoneNorm.includes(query) ||
      visitNorm.includes(query) ||
      testCodesCompact.includes(compactQ)
    ) {
      results.push({
        item,
        priorityTier: 2,
        priorityLabelAr: 'أولوية 2 — تطابق مباشر',
        matchReason: 'PREFIX_OR_TEST_CODE',
        score: 70 + recencyBoost,
      });
      continue;
    }

    // Tier 3: Substring, test name match, or fuzzy trigram similarity
    const nameContains = nameArNorm.includes(query) || nameEnNorm.includes(query);
    const testMatches =
      testCodesCompact.some((c) => c.includes(compactQ)) ||
      testNamesNorm.some((n) => n.includes(query));
    const sim = Math.max(trigramSimilarity(nameArNorm, query), trigramSimilarity(nameEnNorm, query));

    if (nameContains || testMatches || sim >= 0.28) {
      results.push({
        item,
        priorityTier: 3,
        priorityLabelAr: 'أولوية 3 — تطابق جزئي / تحليل',
        matchReason: testMatches ? 'TEST_MATCH' : 'PARTIAL_OR_FUZZY',
        score: (nameContains ? 50 : testMatches ? 45 : Math.round(sim * 40)) + recencyBoost,
      });
    }
  }

  return results.sort((a, b) => {
    if (a.priorityTier !== b.priorityTier) return a.priorityTier - b.priorityTier;
    return b.score - a.score;
  });
}
