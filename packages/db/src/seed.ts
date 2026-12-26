import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import {
  calculateExactAge,
  evaluateClinicalFormula,
  evaluateNumericFlag,
  generateUuidV7,
  matchReferenceRange,
  normalizeBilingualText,
} from '@lims/clinical-engine';
import { generateLicenseKeyPair, signLicenseToken } from '@lims/license-crypto';
import { seedTenantMasterCatalog } from './index';

const prisma = new PrismaClient();

async function main() {
  console.log('🚀 Initializing Enterprise Hybrid SaaS LIMS database...');

  // Apply PostgreSQL pg_trgm indexes and RLS policies
  const sqlPath = path.join(__dirname, '../prisma/rls_and_indexes.sql');
  if (fs.existsSync(sqlPath)) {
    const rawSql = fs.readFileSync(sqlPath, 'utf8');
    const statements = rawSql
      .split(/;\s*\n/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !s.startsWith('--'));
    for (const stmt of statements) {
      try {
        await prisma.$executeRawUnsafe(stmt);
      } catch (err) {
        // Ignore DO block splitting nuances or already existing policies
      }
    }
    try {
      await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS pg_trgm;`);
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS idx_test_aliases_norm_trgm ON test_aliases USING gin (alias_normalized gin_trgm_ops);`,
      );
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS idx_patients_name_trgm ON patients USING gin (full_name_normalized gin_trgm_ops);`,
      );
    } catch {
      // Safe fallback
    }
  }

  // 1. Default SaaS Tenant (معمل النور المرجعي للتحاليل الطبية)
  let tenant = await prisma.tenant.findUnique({ where: { slug: 'alnoor-lab' } });
  const keyPair = generateLicenseKeyPair();

  if (!tenant) {
    const tenantId = generateUuidV7();
    const expiresAt = new Date(Date.now() + 365 * 86_400_000);
    const licenseJwt = signLicenseToken(
      {
        tenantId,
        tenantSlug: 'alnoor-lab',
        planCode: 'ENTERPRISE',
        maxBranches: 10,
        maxUsers: 100,
        features: ['CORE_LIMS', 'HYBRID_SYNC', 'MOBILE_ADMIN', 'ARCHIVE_SEARCH', 'REPRICING_STUDIO'],
        issuedAt: new Date().toISOString(),
        expiresAt: expiresAt.toISOString(),
        offlineGraceDays: 14,
      },
      keyPair.privateKeyPem,
    );

    tenant = await prisma.tenant.create({
      data: {
        id: tenantId,
        slug: 'alnoor-lab',
        nameAr: 'معمل النور المرجعي للتحاليل الطبية',
        nameEn: 'Al-Noor Reference Medical Laboratory',
        subdomain: 'alnoor',
        brandingConfig: {
          primaryColor: '#0F766E',
          accentColor: '#0369A1',
          phone: '19888 / 0100-555-8899',
          addressAr: 'القاهرة — المعادي — شارع 9 بجوار محطة المترو',
          addressEn: 'Cairo — Maadi — Street 9',
          reportFooterAr: 'معتمد وفق معايير الجودة الطبية ISO 15189 — يمكنك التحقق من صحة التقرير بمسح رمز QR',
        },
        subscriptions: {
          create: {
            id: generateUuidV7(),
            planCode: 'ENTERPRISE',
            featureFlags: {
              mobileAdmin: true,
              hybridSync: true,
              archivePrioritySearch: true,
              bulkRepricing: true,
              patientPortal: true,
            },
            quotas: { maxBranches: 10, maxUsers: 100 },
            signedLicenseJwt: licenseJwt,
            publicKeyPem: keyPair.publicKeyPem,
            expiresAt,
            lastCloudSyncAt: new Date(),
          },
        },
      },
    });
  }

  // 2. Central Branch
  let branch = await prisma.branch.findUnique({
    where: { tenantId_code: { tenantId: tenant.id, code: 'B01' } },
  });
  if (!branch) {
    branch = await prisma.branch.create({
      data: {
        id: generateUuidV7(),
        tenantId: tenant.id,
        code: 'B01',
        nameAr: 'الفرع الرئيسي — المعادي (المعمل المركزي)',
        nameEn: 'Main Branch — Maadi Central Lab',
        address: 'شارع 9، المعادي، القاهرة',
        phone: '01005558899',
        isCentralLab: true,
        edgeNodeId: 'edge-maadi-01',
        lastSyncAt: new Date(),
      },
    });
  }

  // 3. Multi-Role Demo Users (password: Admin@123)
  const passwordHash = await bcrypt.hash('Admin@123', 10);
  const demoUsers = [
    { username: 'superadmin', roleCode: 'SUPER_ADMIN', fullNameAr: 'مدير منصة الـ SaaS', fullNameEn: 'SaaS Platform Admin', maxDiscountPct: 100, signatureTitle: 'Platform Administrator' },
    { username: 'owner', roleCode: 'LAB_OWNER', fullNameAr: 'د. خالد عبدالباسط (مدير المعمل)', fullNameEn: 'Dr. Khaled Abdelbaset', maxDiscountPct: 100, signatureTitle: 'Laboratory Director, MD' },
    { username: 'consultant', roleCode: 'MEDICAL_DIRECTOR', fullNameAr: 'أ.د. سارة المنشاوي (استشاري باثولوجيا إكلينيكية)', fullNameEn: 'Prof. Sara El-Menshawy', maxDiscountPct: 50, signatureTitle: 'Consultant Clinical Pathologist' },
    { username: 'chemist', roleCode: 'CHEMIST', fullNameAr: 'أ. محمود طارق (أخصائي تحاليل)', fullNameEn: 'Mahmoud Tarek', maxDiscountPct: 0 },
    { username: 'phleb', roleCode: 'PHLEBOTOMIST', fullNameAr: 'أ. كريم سامي (فني سحب)', fullNameEn: 'Karim Samy', maxDiscountPct: 0 },
    { username: 'reception', roleCode: 'RECEPTIONIST', fullNameAr: 'أ. ندى حسن (استقبال وخزينة)', fullNameEn: 'Nada Hassan', maxDiscountPct: 10 },
    { username: 'accountant', roleCode: 'ACCOUNTANT', fullNameAr: 'أ. طارق منصور (محاسب)', fullNameEn: 'Tarek Mansour', maxDiscountPct: 25 },
  ];

  const userMap = new Map<string, string>();
  for (const u of demoUsers) {
    const existing = await prisma.user.findUnique({
      where: { tenantId_username: { tenantId: tenant.id, username: u.username } },
    });
    if (existing) {
      userMap.set(u.username, existing.id);
    } else {
      const created = await prisma.user.create({
        data: {
          id: generateUuidV7(),
          tenantId: tenant.id,
          defaultBranchId: branch.id,
          username: u.username,
          passwordHash,
          roleCode: u.roleCode,
          fullNameAr: u.fullNameAr,
          fullNameEn: u.fullNameEn,
          maxDiscountPct: u.maxDiscountPct,
          signatureTitle: u.signatureTitle,
        },
      });
      userMap.set(u.username, created.id);
    }
  }

  // 4. Seed Full 16-Department Master Medical Catalog & Abbreviations
  const catalogStats = await seedTenantMasterCatalog(prisma, tenant.id);
  console.log(
    `✅ Master Catalog Seeded: ${catalogStats.departmentsCount} departments, ${catalogStats.testsCount} tests, ${catalogStats.packagesCount} packages.`,
  );

  // 5. Open Active Cash Shift
  const receptionistId = userMap.get('reception')!;
  const consultantId = userMap.get('consultant')!;
  const chemistId = userMap.get('chemist')!;

  let shift = await prisma.cashShift.findFirst({
    where: { tenantId: tenant.id, status: 'OPEN' },
  });
  if (!shift) {
    shift = await prisma.cashShift.create({
      data: {
        id: generateUuidV7(),
        tenantId: tenant.id,
        branchId: branch.id,
        cashierId: receptionistId,
        openingBalance: 1000,
        expectedCash: 1000,
        status: 'OPEN',
      },
    });
  }

  // 6. Seed Realistic Archived Clinical Visits for Immediate Archive & Portal Demo
  const existingVisitsCount = await prisma.visit.count({ where: { tenantId: tenant.id } });
  if (existingVisitsCount === 0) {
    const samplePatients = [
      { mrn: 'MRN-1001', nameAr: 'أحمد محمد محمود', nameEn: 'Ahmed Mohamed Mahmoud', phone: '01012345678', nid: '29005140101234', gender: 'MALE' as const, dob: '1990-05-14' },
      { mrn: 'MRN-1002', nameAr: 'فاطمة إبراهيم السيد', nameEn: 'Fatma Ibrahim El-Sayed', phone: '01123456789', nid: '29409200105678', gender: 'FEMALE' as const, dob: '1994-09-20' },
      { mrn: 'MRN-1003', nameAr: 'يوسف كريم عبدالله', nameEn: 'Youssef Karim Abdullah', phone: '01234567890', nid: '32203100109988', gender: 'MALE' as const, dob: '2022-03-10' },
    ];

    const createdPatients: Array<{ id: string; gender: 'MALE' | 'FEMALE'; dob: string }> = [];
    for (const p of samplePatients) {
      const pid = generateUuidV7();
      await prisma.patient.create({
        data: {
          id: pid,
          tenantId: tenant.id,
          mrn: p.mrn,
          fullNameAr: p.nameAr,
          fullNameEn: p.nameEn,
          fullNameNormalized: normalizeBilingualText(`${p.nameAr} ${p.nameEn}`),
          nationalId: p.nid,
          phone: p.phone,
          whatsappPhone: p.phone,
          gender: p.gender,
          dateOfBirth: new Date(p.dob),
        },
      });
      createdPatients.push({ id: pid, gender: p.gender, dob: p.dob });
    }

    const hba1cTest = await prisma.testDefinition.findUnique({
      where: { tenantId_code: { tenantId: tenant.id, code: 'HBA1C' } },
      include: { parameters: { include: { referenceRanges: true } } },
    });
    const lipidTest = await prisma.testDefinition.findUnique({
      where: { tenantId_code: { tenantId: tenant.id, code: 'LIPID' } },
      include: { parameters: { include: { referenceRanges: true } } },
    });
    const tshTest = await prisma.testDefinition.findUnique({
      where: { tenantId_code: { tenantId: tenant.id, code: 'TSH' } },
      include: { parameters: { include: { referenceRanges: true } } },
    });

    if (hba1cTest && lipidTest) {
      const p0 = createdPatients[0];
      const age = calculateExactAge(p0.dob);
      const visitId = generateUuidV7();
      const sample1 = generateUuidV7();
      const sample2 = generateUuidV7();
      const order1 = generateUuidV7();
      const order2 = generateUuidV7();

      await prisma.visit.create({
        data: {
          id: visitId,
          tenantId: tenant.id,
          branchId: branch.id,
          patientId: p0.id,
          visitNumber: 'B01-261226-0001',
          ageAtVisitDays: age.totalDays,
          physiologicalState: 'FASTING',
          priority: 'ROUTINE',
          referringDoctorName: 'د. حسام الدين الشريف',
          subtotal: hba1cTest.basePrice + lipidTest.basePrice,
          discountAmount: 0,
          netTotal: hba1cTest.basePrice + lipidTest.basePrice,
          paidAmount: hba1cTest.basePrice + lipidTest.basePrice,
          status: 'COMPLETED',
          portalAccessCode: '482910',
          createdById: receptionistId,
          createdAt: new Date(Date.now() - 2 * 86_400_000),
          samples: {
            create: [
              { id: sample1, tenantId: tenant.id, barcode: 'SMP-261224-001', sampleType: 'WHOLE_BLOOD', tubeColor: 'LAVENDER_EDTA', status: 'COMPLETED', collectedById: userMap.get('phleb'), collectedAt: new Date(Date.now() - 2 * 86_400_000), receivedById: chemistId, receivedAt: new Date(Date.now() - 2 * 86_400_000) },
              { id: sample2, tenantId: tenant.id, barcode: 'SMP-261224-002', sampleType: 'SERUM', tubeColor: 'YELLOW_SERUM_GEL', status: 'COMPLETED', collectedById: userMap.get('phleb'), collectedAt: new Date(Date.now() - 2 * 86_400_000), receivedById: chemistId, receivedAt: new Date(Date.now() - 2 * 86_400_000) },
            ],
          },
          orders: {
            create: [
              {
                id: order1,
                tenantId: tenant.id,
                testId: hba1cTest.id,
                sampleId: sample1,
                priceCharged: hba1cTest.basePrice,
                workflowStatus: 'MEDICALLY_APPROVED',
                techVerifiedById: chemistId,
                techVerifiedAt: new Date(Date.now() - 2 * 86_400_000),
                medApprovedById: consultantId,
                medApprovedAt: new Date(Date.now() - 2 * 86_400_000),
              },
              {
                id: order2,
                tenantId: tenant.id,
                testId: lipidTest.id,
                sampleId: sample2,
                priceCharged: lipidTest.basePrice,
                workflowStatus: 'MEDICALLY_APPROVED',
                techVerifiedById: chemistId,
                techVerifiedAt: new Date(Date.now() - 2 * 86_400_000),
                medApprovedById: consultantId,
                medApprovedAt: new Date(Date.now() - 2 * 86_400_000),
              },
            ],
          },
          payments: {
            create: {
              id: generateUuidV7(),
              tenantId: tenant.id,
              shiftId: shift.id,
              paymentType: 'COLLECTION',
              paymentMethod: 'CASH',
              amount: hba1cTest.basePrice + lipidTest.basePrice,
              createdById: receptionistId,
            },
          },
          reportReleases: {
            create: {
              id: generateUuidV7(),
              tenantId: tenant.id,
              verificationToken: 'QR-ALNOOR-261226-0001',
              releaseVersion: 1,
              isFinancialUnlocked: true,
              publishedToCloudAt: new Date(),
            },
          },
        },
      });

      // Populate HbA1c + calculated eAG
      const hba1cParam = hba1cTest.parameters.find((p) => p.code === 'HBA1C')!;
      const eagParam = hba1cTest.parameters.find((p) => p.code === 'EAG')!;
      const hba1cVal = 6.8;
      const eagVal = evaluateClinicalFormula(eagParam.formulaExpr!, { HBA1C: hba1cVal }, 0).value!;
      for (const [param, val] of [
        [hba1cParam, hba1cVal],
        [eagParam, eagVal],
      ] as const) {
        const range = matchReferenceRange(param.referenceRanges as any, { ageInDays: age.totalDays, gender: p0.gender });
        const evalRes = evaluateNumericFlag(val, range);
        await prisma.resultValue.create({
          data: {
            id: generateUuidV7(),
            tenantId: tenant.id,
            visitOrderId: order1,
            parameterId: param.id,
            rawValue: String(val),
            numericValue: val,
            flag: evalRes.flag,
            unitSnapshot: param.unit,
            rangeSnapshot: evalRes.rangeSnapshot,
            enteredById: chemistId,
          },
        });
      }

      // Populate Lipid Profile + auto-calculated Friedewald LDL / VLDL / Non-HDL
      const lipidInputs: Record<string, number> = { CHOL: 228, TG: 185, HDL: 42 };
      for (const param of lipidTest.parameters) {
        const val =
          param.inputType === 'FORMULA' && param.formulaExpr
            ? evaluateClinicalFormula(param.formulaExpr, lipidInputs, param.decimalPlaces).value!
            : lipidInputs[param.code];
        const range = matchReferenceRange(param.referenceRanges as any, { ageInDays: age.totalDays, gender: p0.gender });
        const evalRes = evaluateNumericFlag(val, range);
        await prisma.resultValue.create({
          data: {
            id: generateUuidV7(),
            tenantId: tenant.id,
            visitOrderId: order2,
            parameterId: param.id,
            rawValue: String(val),
            numericValue: val,
            flag: evalRes.flag,
            unitSnapshot: param.unit,
            rangeSnapshot: evalRes.rangeSnapshot,
            enteredById: chemistId,
          },
        });
      }

      // Second visit for Patient 2 (Pregnant T1 TSH - demonstrates dynamic pregnancy reference range!)
      if (tshTest) {
        const p1 = createdPatients[1];
        const age1 = calculateExactAge(p1.dob);
        const v2 = generateUuidV7();
        const s3 = generateUuidV7();
        const o3 = generateUuidV7();
        await prisma.visit.create({
          data: {
            id: v2,
            tenantId: tenant.id,
            branchId: branch.id,
            patientId: p1.id,
            visitNumber: 'B01-261226-0002',
            ageAtVisitDays: age1.totalDays,
            physiologicalState: 'PREGNANT_T1',
            priority: 'STAT',
            referringDoctorName: 'د. منى عبد العزيز (نساء وتوليد)',
            subtotal: tshTest.basePrice,
            discountAmount: 0,
            netTotal: tshTest.basePrice,
            paidAmount: tshTest.basePrice,
            status: 'COMPLETED',
            portalAccessCode: '771205',
            createdById: receptionistId,
            samples: {
              create: { id: s3, tenantId: tenant.id, barcode: 'SMP-261226-003', sampleType: 'SERUM', tubeColor: 'YELLOW_SERUM_GEL', status: 'COMPLETED', collectedById: userMap.get('phleb'), collectedAt: new Date(), receivedById: chemistId, receivedAt: new Date() },
            },
            orders: {
              create: {
                id: o3,
                tenantId: tenant.id,
                testId: tshTest.id,
                sampleId: s3,
                priceCharged: tshTest.basePrice,
                workflowStatus: 'MEDICALLY_APPROVED',
                techVerifiedById: chemistId,
                techVerifiedAt: new Date(),
                medApprovedById: consultantId,
                medApprovedAt: new Date(),
              },
            },
            payments: {
              create: {
                id: generateUuidV7(),
                tenantId: tenant.id,
                shiftId: shift.id,
                paymentType: 'COLLECTION',
                paymentMethod: 'INSTAPAY',
                amount: tshTest.basePrice,
                createdById: receptionistId,
              },
            },
            reportReleases: {
              create: {
                id: generateUuidV7(),
                tenantId: tenant.id,
                verificationToken: 'QR-ALNOOR-261226-0002',
                releaseVersion: 1,
                isFinancialUnlocked: true,
                publishedToCloudAt: new Date(),
              },
            },
          },
        });
        const tshParam = tshTest.parameters[0];
        const range = matchReferenceRange(tshParam.referenceRanges as any, {
          ageInDays: age1.totalDays,
          gender: 'FEMALE',
          physiologicalState: 'PREGNANT_T1',
        });
        const evalRes = evaluateNumericFlag(3.45, range); // High for 1st trimester (max 2.5)!
        await prisma.resultValue.create({
          data: {
            id: generateUuidV7(),
            tenantId: tenant.id,
            visitOrderId: o3,
            parameterId: tshParam.id,
            rawValue: '3.45',
            numericValue: 3.45,
            flag: evalRes.flag,
            unitSnapshot: tshParam.unit,
            rangeSnapshot: evalRes.rangeSnapshot,
            enteredById: chemistId,
          },
        });
      }

      // Pending Mobile Approval Request demo
      await prisma.approvalRequest.create({
        data: {
          id: generateUuidV7(),
          tenantId: tenant.id,
          requestType: 'DISCOUNT_OVERRIDE',
          entityId: visitId,
          titleAr: 'طلب موافقة خصم استثنائي 20% — فرع المعادي',
          details: { requestedPct: 20, maxAllowedPct: 10, reason: 'مريض كبار سن — متابعة شهرية منتظمة', amountEgp: 92 },
          requestedById: receptionistId,
          status: 'PENDING',
        },
      });
    }
  }

  console.log('🎉 Database seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
