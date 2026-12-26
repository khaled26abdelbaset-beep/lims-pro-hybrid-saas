import { Gender, PhysiologicalState, ResultFlag } from '@lims/shared-types';

export interface ReferenceRangeRule {
  id: string;
  gender: Gender;
  ageMinDays: number;
  ageMaxDays: number;
  physiologicalState: PhysiologicalState;
  lowNormal: number | null;
  highNormal: number | null;
  criticalLow: number | null;
  criticalHigh: number | null;
  displayText: string | null;
}

export interface AgeBreakdown {
  totalDays: number;
  years: number;
  months: number;
  days: number;
  labelAr: string;
  labelEn: string;
}

/**
 * Computes exact patient age in days, years, months, and remaining days (crucial for neonates & pediatrics).
 */
export function calculateExactAge(dateOfBirth: Date | string, referenceDate: Date = new Date()): AgeBreakdown {
  const dob = typeof dateOfBirth === 'string' ? new Date(dateOfBirth) : dateOfBirth;
  const totalDays = Math.max(0, Math.floor((referenceDate.getTime() - dob.getTime()) / 86_400_000));

  let years = referenceDate.getUTCFullYear() - dob.getUTCFullYear();
  let months = referenceDate.getUTCMonth() - dob.getUTCMonth();
  let days = referenceDate.getUTCDate() - dob.getUTCDate();

  if (days < 0) {
    months--;
    const prevMonthLastDay = new Date(
      Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), 0),
    ).getUTCDate();
    days += prevMonthLastDay;
  }
  if (months < 0) {
    years--;
    months += 12;
  }

  years = Math.max(0, years);
  months = Math.max(0, months);
  days = Math.max(0, days);

  let labelAr = `${years} سنة`;
  let labelEn = `${years}Y`;
  if (years === 0 && months === 0) {
    labelAr = `${days} يوم`;
    labelEn = `${days}D`;
  } else if (years === 0) {
    labelAr = `${months} شهر و ${days} يوم`;
    labelEn = `${months}M ${days}D`;
  } else if (years < 3) {
    labelAr = `${years} سنة و ${months} شهر`;
    labelEn = `${years}Y ${months}M`;
  }

  return { totalDays, years, months, days, labelAr, labelEn };
}

/**
 * Selects the most clinically specific reference range matching patient age (in days),
 * biological gender, and physiological state (pregnancy trimester, menstrual phase, fasting).
 */
export function matchReferenceRange(
  ranges: ReferenceRangeRule[],
  context: {
    ageInDays: number;
    gender: 'MALE' | 'FEMALE';
    physiologicalState?: PhysiologicalState;
  },
): ReferenceRangeRule | null {
  const targetState = context.physiologicalState ?? 'NORMAL';

  const candidates = ranges.filter(
    (r) =>
      context.ageInDays >= r.ageMinDays &&
      context.ageInDays <= r.ageMaxDays &&
      (r.gender === context.gender || r.gender === 'ANY') &&
      (r.physiologicalState === targetState || r.physiologicalState === 'NORMAL'),
  );

  if (candidates.length === 0) return null;

  // Specificity scoring: exact physiologicalState > exact gender > narrowest age band
  candidates.sort((a, b) => {
    const stateScoreA = a.physiologicalState === targetState ? 2 : 0;
    const stateScoreB = b.physiologicalState === targetState ? 2 : 0;
    if (stateScoreA !== stateScoreB) return stateScoreB - stateScoreA;

    const genderScoreA = a.gender === context.gender ? 1 : 0;
    const genderScoreB = b.gender === context.gender ? 1 : 0;
    if (genderScoreA !== genderScoreB) return genderScoreB - genderScoreA;

    const spanA = a.ageMaxDays - a.ageMinDays;
    const spanB = b.ageMaxDays - b.ageMinDays;
    return spanA - spanB;
  });

  return candidates[0];
}

/**
 * Evaluates a numeric result against the matched reference range and returns the clinical ISO flag
 * plus an immutable formatted range snapshot string for permanent report archiving.
 */
export function evaluateNumericFlag(
  numericValue: number,
  range: ReferenceRangeRule | null,
): { flag: ResultFlag; rangeSnapshot: string } {
  if (!range) {
    return { flag: 'NORMAL', rangeSnapshot: '—' };
  }

  const rangeSnapshot = formatRangeSnapshot(range);

  if (range.criticalLow !== null && numericValue <= range.criticalLow) {
    return { flag: 'CRITICAL_LOW', rangeSnapshot };
  }
  if (range.criticalHigh !== null && numericValue >= range.criticalHigh) {
    return { flag: 'CRITICAL_HIGH', rangeSnapshot };
  }
  if (range.lowNormal !== null && numericValue < range.lowNormal) {
    return { flag: 'LOW', rangeSnapshot };
  }
  if (range.highNormal !== null && numericValue > range.highNormal) {
    return { flag: 'HIGH', rangeSnapshot };
  }
  return { flag: 'NORMAL', rangeSnapshot };
}

export function formatRangeSnapshot(range: ReferenceRangeRule): string {
  if (range.displayText && range.displayText.trim().length > 0) {
    return range.displayText.trim();
  }
  if (range.lowNormal !== null && range.highNormal !== null) {
    return `${range.lowNormal} – ${range.highNormal}`;
  }
  if (range.highNormal !== null) {
    return `< ${range.highNormal}`;
  }
  if (range.lowNormal !== null) {
    return `> ${range.lowNormal}`;
  }
  return '—';
}

/**
 * Evaluates qualitative results (Positive/Reactive/Detected -> ABNORMAL, Negative/Non-Reactive -> NORMAL).
 */
export function evaluateQualitativeFlag(rawValue: string): ResultFlag {
  const norm = rawValue.trim().toLowerCase();
  if (
    norm.includes('positive') ||
    norm.includes('reactive') && !norm.includes('non-reactive') && !norm.includes('non reactive') ||
    norm.includes('detected') && !norm.includes('not detected') ||
    norm.includes('إيجابي') ||
    norm.startsWith('+')
  ) {
    return 'ABNORMAL';
  }
  return 'NORMAL';
}
