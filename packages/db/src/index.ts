import { PrismaClient } from '@prisma/client';
import { compactSearchKey, generateUuidV7, normalizeBilingualText } from '@lims/clinical-engine';
import { MASTER_DEPARTMENTS, MASTER_PACKAGES, MASTER_TESTS } from './master-catalog-data';
import { EXTENDED_MARKET_TESTS } from './market-catalog-extended';

export { PrismaClient } from '@prisma/client';
export * from '@prisma/client';
export * from './master-catalog-data';
export * from './market-catalog-extended';

/**
 * Reusable Master Catalog Seeder — provisions all 16 departments, 250+ real market tests
 * (both in-house routine and specialized outsource send-out tests), sub-parameters,
 * dynamic reference ranges, bilingual aliases/abbreviations, and standard packages into any SaaS Tenant.
 */
export async function seedTenantMasterCatalog(prisma: PrismaClient, tenantId: string) {
  const deptMap = new Map<string, string>();

  for (const dept of MASTER_DEPARTMENTS) {
    const existing = await prisma.labDepartment.findUnique({
      where: { tenantId_code: { tenantId, code: dept.code } },
    });
    if (existing) {
      deptMap.set(dept.code, existing.id);
    } else {
      const created = await prisma.labDepartment.create({
        data: {
          id: generateUuidV7(),
          tenantId,
          code: dept.code,
          nameAr: dept.nameAr,
          nameEn: dept.nameEn,
          iconKey: dept.iconKey,
          displayOrder: dept.displayOrder,
        },
      });
      deptMap.set(dept.code, created.id);
    }
  }

  const testMap = new Map<string, string>();
  const allMasterTests: Array<(typeof MASTER_TESTS)[number] & { isOutsourced?: boolean; outsourceCost?: number }> = [
    ...MASTER_TESTS,
    ...EXTENDED_MARKET_TESTS,
  ];

  for (const t of allMasterTests) {
    const departmentId = deptMap.get(t.departmentCode);
    if (!departmentId) continue;

    const existing = await prisma.testDefinition.findUnique({
      where: { tenantId_code: { tenantId, code: t.code } },
    });
    if (existing) {
      testMap.set(t.code, existing.id);
      continue;
    }

    const testId = generateUuidV7();
    await prisma.testDefinition.create({
      data: {
        id: testId,
        tenantId,
        departmentId,
        code: t.code,
        loincCode: t.loincCode,
        nameEn: t.nameEn,
        nameAr: t.nameAr,
        nameNormalized: normalizeBilingualText(`${t.code} ${t.nameEn} ${t.nameAr}`),
        testType: t.testType,
        sampleType: t.sampleType,
        tubeColor: t.tubeColor,
        disambiguationTag: t.disambiguationTag,
        tatMinutes: t.tatMinutes,
        basePrice: t.basePrice,
        isOutsourced: t.isOutsourced ?? false,
        outsourceCost: t.outsourceCost ?? null,
        prepInstructionsAr: t.prepInstructionsAr,
        prepInstructionsEn: t.prepInstructionsEn,
        parameters: {
          create: t.parameters.map((p, idx) => ({
            id: generateUuidV7(),
            tenantId,
            code: p.code,
            nameEn: p.nameEn,
            nameAr: p.nameAr,
            groupTitle: p.groupTitle,
            unit: p.unit,
            inputType: p.inputType ?? 'NUMERIC',
            selectOptions: p.selectOptions ?? undefined,
            formulaExpr: p.formulaExpr,
            decimalPlaces: p.decimalPlaces ?? 2,
            displayOrder: idx + 1,
            referenceRanges: {
              create: (p.ranges ?? []).map((r) => ({
                id: generateUuidV7(),
                tenantId,
                gender: r.gender ?? 'ANY',
                ageMinDays: r.ageMinDays ?? 0,
                ageMaxDays: r.ageMaxDays ?? 43800,
                physiologicalState: r.physiologicalState ?? 'NORMAL',
                lowNormal: r.lowNormal ?? null,
                highNormal: r.highNormal ?? null,
                criticalLow: r.criticalLow ?? null,
                criticalHigh: r.criticalHigh ?? null,
                displayText: r.displayText ?? null,
              })),
            },
          })),
        },
        aliases: {
          create: t.aliases.map((a) => ({
            id: generateUuidV7(),
            tenantId,
            aliasText: a.text,
            aliasNormalized: normalizeBilingualText(a.text),
            aliasCompact: compactSearchKey(a.text),
            aliasType: a.type,
            priorityWeight: a.weight ?? 50,
          })),
        },
      },
    });
    testMap.set(t.code, testId);
  }

  for (const pkg of MASTER_PACKAGES) {
    const existing = await prisma.testPackage.findUnique({
      where: { tenantId_code: { tenantId, code: pkg.code } },
    });
    if (existing) continue;

    const validTestIds = pkg.testCodes.map((c) => testMap.get(c)).filter((id): id is string => Boolean(id));
    await prisma.testPackage.create({
      data: {
        id: generateUuidV7(),
        tenantId,
        code: pkg.code,
        nameAr: pkg.nameAr,
        nameEn: pkg.nameEn,
        descriptionAr: pkg.descriptionAr,
        packagePrice: pkg.packagePrice,
        items: {
          create: validTestIds.map((testId) => ({
            id: generateUuidV7(),
            testId,
          })),
        },
      },
    });
  }

  return {
    departmentsCount: deptMap.size,
    testsCount: testMap.size,
    packagesCount: MASTER_PACKAGES.length,
  };
}
