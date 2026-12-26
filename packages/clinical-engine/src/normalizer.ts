const ARABIC_DIACRITICS_REGEX = /[\u064B-\u065F\u0670\u0640]/g;

/**
 * Normalizes Arabic and English medical text/abbreviations for sub-20ms bilingual matching.
 * - Unifies Arabic Alef variants (أ/إ/آ/ٱ -> ا), Teh Marbuta (ة -> ه), Alef Maksura (ى -> ي), Hamza forms.
 * - Strips Arabic tashkeel/tatweel.
 * - Lowercases Latin text, converts Arabic-Indic digits to Western digits, and normalizes punctuation.
 */
export function normalizeBilingualText(input: string): string {
  if (!input) return '';

  return input
    .trim()
    .replace(ARABIC_DIACRITICS_REGEX, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .toLowerCase()
    .replace(/[_\-./\\,()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Compact alphanumeric key without spaces (e.g. "Hb A1c" -> "hba1c", "2-hr PP" -> "2hrpp").
 */
export function compactSearchKey(input: string): string {
  return normalizeBilingualText(input).replace(/\s+/g, '');
}

/**
 * Computes trigram similarity score [0..1] mirroring PostgreSQL pg_trgm for instant client/server ranking.
 */
export function trigramSimilarity(a: string, b: string): number {
  const normA = normalizeBilingualText(a);
  const normB = normalizeBilingualText(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const toTrigrams = (s: string): Set<string> => {
    const padded = `  ${s} `;
    const set = new Set<string>();
    for (let i = 0; i < padded.length - 2; i++) {
      set.add(padded.slice(i, i + 3));
    }
    return set;
  };

  const tA = toTrigrams(normA);
  const tB = toTrigrams(normB);
  let intersection = 0;
  for (const tri of tA) {
    if (tB.has(tri)) intersection++;
  }
  const union = tA.size + tB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}
