import { describe, expect, it } from 'vitest';
import {
  calculateExactAge,
  compactSearchKey,
  consolidateSpecimenTubes,
  evaluateClinicalFormula,
  evaluateNumericFlag,
  evaluateQualitativeFlag,
  generateUuidV7,
  matchReferenceRange,
  normalizeBilingualText,
  rankArchiveCandidates,
  ReferenceRangeRule,
} from './index';

describe('@lims/clinical-engine', () => {
  it('generates valid time-ordered UUIDv7 IDs', () => {
    const id1 = generateUuidV7();
    const id2 = generateUuidV7();
    expect(id1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(id1).not.toBe(id2);
  });

  it('normalizes Arabic spelling variants and English abbreviations identically', () => {
    expect(normalizeBilingualText('صورة دَم كَاملة')).toBe(normalizeBilingualText('صوره دم كامله'));
    expect(normalizeBilingualText('أحمد إبراهيم')).toBe(normalizeBilingualText('احمد ابراهيم'));
    expect(normalizeBilingualText('سكر تراكمى')).toBe(normalizeBilingualText('سكر تراكمي'));
    expect(compactSearchKey('Hb-A1c')).toBe('hba1c');
    expect(compactSearchKey('2-Hr PP')).toBe('2hrpp');
  });

  it('evaluates Friedewald LDL with TG >= 400 clinical guard and arithmetic formulas', () => {
    const normalLdl = evaluateClinicalFormula('FRIEDEWALD_LDL', { CHOL: 200, HDL: 50, TG: 150 }, 1);
    expect(normalLdl.value).toBe(120);
    expect(normalLdl.warning).toBeUndefined();

    const highTgLdl = evaluateClinicalFormula('FRIEDEWALD_LDL', { CHOL: 260, HDL: 40, TG: 450 }, 1);
    expect(highTgLdl.value).toBeNull();
    expect(highTgLdl.warning).toContain('400');

    const homa = evaluateClinicalFormula('(FBS * INSULIN) / 405', { FBS: 100, INSULIN: 10 }, 2);
    expect(homa.value).toBe(2.47);

    const egfr = evaluateClinicalFormula('CKD_EPI_EGFR', { CREAT: 0.9 }, 1, { ageYears: 35, gender: 'MALE' });
    expect(egfr.value).toBeGreaterThan(90);
  });

  it('matches exact neonate/pediatric/pregnancy/cycle reference ranges and computes ISO flags', () => {
    const ageNeonate = calculateExactAge('2026-12-21', new Date('2026-12-26'));
    expect(ageNeonate.totalDays).toBe(5);
    expect(ageNeonate.labelAr).toBe('5 يوم');

    const ranges: ReferenceRangeRule[] = [
      {
        id: 'adult-normal',
        gender: 'FEMALE',
        ageMinDays: 5475,
        ageMaxDays: 43800,
        physiologicalState: 'NORMAL',
        lowNormal: 0.4,
        highNormal: 4.5,
        criticalLow: 0.05,
        criticalHigh: 25,
        displayText: '0.4 – 4.5 mIU/L',
      },
      {
        id: 'preg-t1',
        gender: 'FEMALE',
        ageMinDays: 5475,
        ageMaxDays: 18250,
        physiologicalState: 'PREGNANT_T1',
        lowNormal: 0.1,
        highNormal: 2.5,
        criticalLow: 0.05,
        criticalHigh: 15,
        displayText: '0.1 – 2.5 mIU/L (1st Trimester)',
      },
    ];

    const matched = matchReferenceRange(ranges, {
      ageInDays: 10500,
      gender: 'FEMALE',
      physiologicalState: 'PREGNANT_T1',
    });
    expect(matched?.id).toBe('preg-t1');

    const evaluated = evaluateNumericFlag(3.2, matched);
    expect(evaluated.flag).toBe('HIGH');
    expect(evaluated.rangeSnapshot).toContain('1st Trimester');

    expect(evaluateQualitativeFlag('Reactive')).toBe('ABNORMAL');
    expect(evaluateQualitativeFlag('Non-Reactive')).toBe('NORMAL');
  });

  it('consolidates compatible tests into minimal specimen tubes', () => {
    const tubes = consolidateSpecimenTubes([
      { testId: '1', testCode: 'ALT', sampleType: 'SERUM', tubeColor: 'YELLOW_SERUM_GEL' },
      { testId: '2', testCode: 'AST', sampleType: 'SERUM', tubeColor: 'YELLOW_SERUM_GEL' },
      { testId: '3', testCode: 'CREAT', sampleType: 'SERUM', tubeColor: 'YELLOW_SERUM_GEL' },
      { testId: '4', testCode: 'CBC', sampleType: 'WHOLE_BLOOD', tubeColor: 'LAVENDER_EDTA' },
    ]);
    expect(tubes).toHaveLength(2);
    expect(tubes[0].testCodes).toEqual(['ALT', 'AST', 'CREAT']);
    expect(tubes[1].testCodes).toEqual(['CBC']);
  });

  it('ranks clinical archive records strictly by Priority 1 -> 2 -> 3', () => {
    const candidates = [
      {
        visitId: 'v1',
        visitNumber: 'B01-261226-0001',
        patientNameAr: 'أحمد محمد علي',
        phone: '01011112222',
        barcodes: ['SMP-001'],
        testCodes: ['CBC'],
        testNamesAr: ['صورة دم كاملة'],
        testNamesEn: ['Complete Blood Count'],
        createdAt: new Date('2026-12-20T10:00:00Z'),
      },
      {
        visitId: 'v2',
        visitNumber: 'B01-261226-0002',
        patientNameAr: 'احمد محمود حسن',
        phone: '01099998888',
        barcodes: ['SMP-002'],
        testCodes: ['HBA1C'],
        testNamesAr: ['السكر التراكمي'],
        testNamesEn: ['Glycated Hemoglobin'],
        createdAt: new Date('2026-12-25T10:00:00Z'),
      },
      {
        visitId: 'v3',
        visitNumber: 'B01-261226-0003',
        patientNameAr: 'محمود أحمد إبراهيم',
        phone: '01233334444',
        barcodes: ['SMP-003'],
        testCodes: ['TSH'],
        testNamesAr: ['تحليل الغدة الدرقية'],
        testNamesEn: ['TSH'],
        createdAt: new Date('2026-12-26T09:00:00Z'),
      },
    ];

    const exact = rankArchiveCandidates(candidates, 'احمد محمد علي');
    expect(exact[0].item.visitId).toBe('v1');
    expect(exact[0].priorityTier).toBe(1);

    const byPrefixAndRecency = rankArchiveCandidates(candidates, 'أحمد');
    expect(byPrefixAndRecency[0].item.visitId).toBe('v2'); // starts with احمد & newer than v1
    expect(byPrefixAndRecency[0].priorityTier).toBe(2);
    expect(byPrefixAndRecency[2].item.visitId).toBe('v3'); // contains احمد in middle
    expect(byPrefixAndRecency[2].priorityTier).toBe(3);
  });
});
