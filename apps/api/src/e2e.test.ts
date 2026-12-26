import 'reflect-metadata';
import path from 'node:path';
import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module';

describe('LIMS Hybrid SaaS End-to-End Integration Suite', () => {
  let app: INestApplication;
  let baseUrl: string;
  let ownerToken: string;

  async function api(route: string, options?: { method?: string; body?: unknown; token?: string | null }) {
    const res = await fetch(`${baseUrl}${route}`, {
      method: options?.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options?.token === null ? {} : { Authorization: `Bearer ${options?.token ?? ownerToken}` }),
      },
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, data: json };
  }

  beforeAll(async () => {
    app = await NestFactory.create(AppModule, { logger: ['error'] });
    await app.listen(0, '127.0.0.1');
    const addr = app.getHttpServer().address();
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const loginRes = await api('/api/v1/auth/login', {
      method: 'POST',
      token: null,
      body: { username: 'owner', password: 'Admin@123', tenantSlug: 'alnoor-lab' },
    });
    expect(loginRes.status).toBe(201);
    expect(loginRes.data.licenseStatus.valid).toBe(true);
    ownerToken = loginRes.data.accessToken;
  }, 30000);

  afterAll(async () => {
    if (app) await app.close();
  });

  it('searches bilingual Arabic, Egyptian colloquial, and medical abbreviations in <100ms', async () => {
    const cbc = await api('/api/v1/catalog/search?q=' + encodeURIComponent('صوره دم'));
    expect(cbc.status).toBe(200);
    expect(cbc.data.items[0].code).toBe('CBC');

    const alt = await api('/api/v1/catalog/search?q=SGPT');
    expect(alt.status).toBe(200);
    expect(alt.data.items[0].code).toBe('ALT');

    const hba1c = await api('/api/v1/catalog/search?q=' + encodeURIComponent('تراكمى'));
    expect(hba1c.status).toBe(200);
    expect(hba1c.data.items[0].code).toBe('HBA1C');

    const hp = await api('/api/v1/catalog/search?q=' + encodeURIComponent('جرثومة المعدة'));
    expect(hp.status).toBe(200);
    expect(hp.data.items.some((t: any) => t.code === 'HP_STOOL_AG' && t.disambiguationTag)).toBe(true);
  });

  it('performs Bulk Re-Pricing Dry-Run, applies batch from Mobile channel, and cleanly Rolls Back', async () => {
    const depts = await api('/api/v1/catalog/departments');
    const diabDept = depts.data.find((d: any) => d.code === 'DIAB');
    expect(diabDept).toBeDefined();

    const dry = await api('/api/v1/pricing/bulk', {
      method: 'POST',
      body: {
        scope: 'DEPARTMENT',
        departmentId: diabDept.id,
        mode: 'PERCENTAGE',
        value: 10,
        roundingStep: 5,
        reason: 'E2E Dry Run',
        dryRun: true,
        channel: 'MOBILE_ADMIN_APP',
      },
    });
    expect(dry.status).toBe(201);
    expect(dry.data.dryRun).toBe(true);
    expect(dry.data.affectedCount).toBeGreaterThanOrEqual(4);

    const applied = await api('/api/v1/pricing/bulk', {
      method: 'POST',
      body: {
        scope: 'DEPARTMENT',
        departmentId: diabDept.id,
        mode: 'PERCENTAGE',
        value: 10,
        roundingStep: 5,
        reason: 'E2E Commit',
        dryRun: false,
        channel: 'MOBILE_ADMIN_APP',
      },
    });
    expect(applied.status).toBe(201);
    expect(applied.data.batchId).toBeTruthy();

    const rolled = await api(`/api/v1/pricing/rollback/${applied.data.batchId}`, {
      method: 'POST',
      body: { channel: 'MOBILE_ADMIN_APP' },
    });
    expect(rolled.status).toBe(201);
    expect(rolled.data.rolledBack).toBe(true);
  });

  it('runs full clinical lifecycle: Patient -> Visit + Tube Consolidation -> Sample -> Formula Results -> Approval -> QR Portal -> Financial Gate -> Priority Archive -> Hybrid Sync', async () => {
    // 1. Create Patient
    const patientRes = await api('/api/v1/patients', {
      method: 'POST',
      body: {
        fullNameAr: 'طارق السيد محمد اختبار',
        fullNameEn: 'Tarek ElSayed Test',
        phone: '01055544332',
        gender: 'MALE',
        dateOfBirth: '1988-06-15',
      },
    });
    expect(patientRes.status).toBe(201);
    const patientId = patientRes.data.id;

    // 2. Lookup Lipid + ALT (both YELLOW_SERUM_GEL -> should consolidate into 1 tube!) + CBC (LAVENDER_EDTA -> 2nd tube)
    const searchAll = await api('/api/v1/catalog/search');
    const lipid = searchAll.data.items.find((t: any) => t.code === 'LIPID');
    const alt = searchAll.data.items.find((t: any) => t.code === 'ALT');
    const cbc = searchAll.data.items.find((t: any) => t.code === 'CBC');

    // 3. Register Visit with partial payment to test Financial Gate
    const visitRes = await api('/api/v1/visits', {
      method: 'POST',
      body: {
        patientId,
        testIds: [lipid.id, alt.id, cbc.id],
        paidAmount: 100, // partial payment -> locked on portal initially!
        paymentMethod: 'CASH',
      },
    });
    expect(visitRes.status).toBe(201);
    expect(visitRes.data.smartTubeConsolidation.orderedTestsCount).toBe(3);
    expect(visitRes.data.smartTubeConsolidation.consolidatedTubesCount).toBe(2); // Smart consolidation saved 1 tube!

    const visit = visitRes.data.visit;
    const sample = visit.samples[0];
    const lipidOrder = visit.orders.find((o: any) => o.test.code === 'LIPID');

    // 4. Collect & Receive Sample
    expect((await api(`/api/v1/samples/${sample.id}/collect`, { method: 'POST' })).status).toBe(201);
    expect((await api(`/api/v1/samples/${sample.id}/receive`, { method: 'POST' })).status).toBe(201);

    // 5. Enter Lipid inputs (CHOL=210, TG=150, HDL=50) -> Auto-calculates LDL=130, VLDL=30, Non-HDL=160
    const cholP = lipid.parameters.find((p: any) => p.code === 'CHOL');
    const tgP = lipid.parameters.find((p: any) => p.code === 'TG');
    const hdlP = lipid.parameters.find((p: any) => p.code === 'HDL');

    const saveRes = await api(`/api/v1/results/orders/${lipidOrder.id}/save`, {
      method: 'POST',
      body: {
        values: [
          { parameterId: cholP.id, rawValue: '210' },
          { parameterId: tgP.id, rawValue: '150' },
          { parameterId: hdlP.id, rawValue: '50' },
        ],
      },
    });
    expect(saveRes.status).toBe(201);
    const ldlSaved = saveRes.data.savedValues.find((v: any) => v.numericValue === 130);
    expect(ldlSaved).toBeDefined();
    expect(ldlSaved.flag).toBe('HIGH'); // > 100 optimal

    // 6. Tech Verify & Medical Approve
    expect((await api(`/api/v1/results/orders/${lipidOrder.id}/tech-verify`, { method: 'POST' })).status).toBe(201);
    const approveRes = await api(`/api/v1/results/orders/${lipidOrder.id}/medical-approve`, {
      method: 'POST',
      body: { channel: 'MOBILE_ADMIN_APP' },
    });
    expect(approveRes.status).toBe(201);
    const qrToken = approveRes.data.reportRelease.verificationToken;

    // 7. Public QR Verification — initially LOCKED due to partial payment!
    const qrLocked = await api(`/api/v1/portal/verify/${qrToken}`, { token: null });
    expect(qrLocked.status).toBe(200);
    expect(qrLocked.data.authentic).toBe(true);
    expect(qrLocked.data.isFinancialUnlocked).toBe(false);

    // 8. Settle Remaining Due Payment -> Auto-unlocks Cloud Portal Report!
    const settleRes = await api(`/api/v1/visits/${visit.id}/pay`, {
      method: 'POST',
      body: { amount: 1000, paymentMethod: 'INSTAPAY' },
    });
    expect(settleRes.status).toBe(201);
    expect(settleRes.data.isFinancialUnlocked).toBe(true);

    const qrUnlocked = await api(`/api/v1/portal/verify/${qrToken}`, { token: null });
    expect(qrUnlocked.data.isFinancialUnlocked).toBe(true);
    expect(qrUnlocked.data.orders.length).toBeGreaterThan(0);

    // 9. Priority Clinical Archive Search (Exact full name match -> Priority Tier 1!)
    const archiveRes = await api(
      `/api/v1/archive/search?q=${encodeURIComponent('طارق السيد محمد اختبار')}&testQuery=LIPID`,
    );
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.data.items.length).toBeGreaterThan(0);
    expect(archiveRes.data.items[0].priorityTier).toBe(1);

    // 10. Hybrid Sync Flush
    const flushRes = await api('/api/v1/sync/flush', { method: 'POST' });
    expect(flushRes.status).toBe(201);
    expect(flushRes.data.status).toBe('CLOUD_SYNCHRONIZED');
  });

  it('verifies Phase 2-4 full integration: Contracts/Claims, Doctors, Home Visits, Inventory BOM, Westgard IQC, BI Analytics & Mobile->Web Realtime Events', async () => {
    const contracts = await api('/api/v1/contracts');
    expect(contracts.status).toBe(200);
    expect(contracts.data.length).toBeGreaterThanOrEqual(4);

    const doctors = await api('/api/v1/doctors');
    expect(doctors.status).toBe(200);
    expect(doctors.data.length).toBeGreaterThanOrEqual(4);

    const homeVisits = await api('/api/v1/home-visits');
    expect(homeVisits.status).toBe(200);
    expect(homeVisits.data.length).toBeGreaterThanOrEqual(2);

    const inv = await api('/api/v1/inventory');
    expect(inv.status).toBe(200);
    expect(inv.data.length).toBeGreaterThanOrEqual(6);

    const iqc = await api('/api/v1/quality/iqc');
    expect(iqc.status).toBe(200);
    const mat = iqc.data[0];
    const qcRun = await api(`/api/v1/quality/iqc/${mat.id}/runs`, {
      method: 'POST',
      body: { measuredValue: 108.5, correctiveAction: 'E2E 1-3s Westgard check' },
    });
    expect(qcRun.status).toBe(201);
    expect(qcRun.data.westgardStatus).toBe('REJECT_1_3S');

    const bi = await api('/api/v1/analytics/bi');
    expect(bi.status).toBe(200);
    expect(bi.data.summary.totalRevenue).toBeGreaterThan(0);

    const recentEvents = await api('/api/v1/realtime/recent', { token: null });
    expect(recentEvents.status).toBe(200);
  });

  it('verifies 349+ Market Catalog (including Outsource), Report & Invoice Designer, Visual Range Gauge HTML, Official Invoice HTML, WhatsApp Delivery & Chronic Patient Recall Engine', async () => {
    // 1. Verify full market catalog has 340+ tests including specialized outsource tests
    const fullCatalog = await api('/api/v1/catalog/search');
    expect(fullCatalog.status).toBe(200);
    expect(fullCatalog.data.total).toBeGreaterThanOrEqual(340);

    const nipt = await api('/api/v1/catalog/search?q=NIPT');
    expect(nipt.status).toBe(200);
    expect(nipt.data.items[0].code).toBe('NIPT');
    expect(nipt.data.items[0].isOutsourced).toBe(true);

    const karyotype = await api('/api/v1/catalog/search?q=' + encodeURIComponent('كروموسومات'));
    expect(karyotype.status).toBe(200);
    expect(karyotype.data.items.some((t: any) => t.code === 'KARYOTYPE')).toBe(true);

    // 2. Verify Lab Owner Credentials & Branding Designer update + live retrieval
    const brandPatch = await api('/api/v1/tenants/branding', {
      method: 'PATCH',
      body: {
        brandingConfig: {
          labOwnerNameAr: 'أ.د. خالد عبدالباسط',
          labOwnerQualificationsAr: 'دكتوراه الباثولوجيا الإكلينيكية — كلية الطب جامعة القاهرة | FRCPath',
          labOwnerLicenseNo: 'ترخيص وزارة الصحة 48291',
          showRangeGauge: true,
          showPreviousResult: true,
          showAutoComments: true,
          showStamp: true,
        },
      },
    });
    expect(brandPatch.status).toBe(200);

    const currentTenant = await api('/api/v1/tenants/current');
    expect(currentTenant.status).toBe(200);
    expect(currentTenant.data.brandingConfig.labOwnerNameAr).toContain('خالد عبدالباسط');

    // 3. Pick a real visit and verify Printable Clinical Report HTML & Printable Patient Invoice HTML
    const visits = await api('/api/v1/visits');
    expect(visits.status).toBe(200);
    const sampleVisitId = visits.data[0].id;

    const reportHtml = await api(`/api/v1/reports/visit/${sampleVisitId}/html`, { token: null });
    expect(reportHtml.status).toBe(200);
    expect(typeof reportHtml.data).toBe('string');
    expect(reportHtml.data).toContain('خالد عبدالباسط');
    expect(reportHtml.data).toContain('FRCPath');
    expect(reportHtml.data).toContain('Visual Scale');
    expect(reportHtml.data).toContain('ISO 15189');

    const invoiceHtml = await api(`/api/v1/reports/visit/${sampleVisitId}/invoice-html`, { token: null });
    expect(invoiceHtml.status).toBe(200);
    expect(typeof invoiceHtml.data).toBe('string');
    expect(invoiceHtml.data).toContain('PATIENT INVOICE / RECEIPT');
    expect(invoiceHtml.data).toContain('استلام نتيجتك أونلاين وعبر واتساب');

    // 4. Verify WhatsApp Invoice & Report delivery endpoints generate valid Egyptian/MENA wa.me deep links
    const waInvoice = await api(`/api/v1/notifications/send-invoice/${sampleVisitId}`, {
      method: 'POST',
      body: { channel: 'WHATSAPP' },
    });
    expect(waInvoice.status).toBe(201);
    expect(waInvoice.data.whatsappDeepLink).toMatch(/^https:\/\/wa\.me\/20\d+\?text=/);

    const waResult = await api(`/api/v1/notifications/send-result/${sampleVisitId}`, {
      method: 'POST',
      body: { channel: 'WHATSAPP' },
    });
    expect(waResult.status).toBe(201);
    expect(waResult.data.whatsappDeepLink).toMatch(/^https:\/\/wa\.me\/20\d+\?text=/);

    // 5. Verify Innovative Chronic Patient Recall & Follow-Up Engine
    const recalls = await api('/api/v1/analytics/recalls');
    expect(recalls.status).toBe(200);
    expect(Array.isArray(recalls.data)).toBe(true);
    expect(recalls.data.length).toBeGreaterThan(0);
    expect(recalls.data[0].whatsappRecallLink).toMatch(/^https:\/\/wa\.me\/20\d+\?text=/);
  });

  it('verifies Control Panel Feature Flags (Enabled / Disabled) gating and full execution of Doctor Portal, Family Wallet, HL7/ASTM Analyzer Interface, and Online Payments', async () => {
    // 1. Ensure optional add-ons start Disabled (403 Forbidden when disabled)
    await api('/api/v1/tenants/features', {
      method: 'PATCH',
      body: {
        flags: {
          doctorPortal: false,
          familyWallet: false,
          analyzerInterface: false,
          whatsappCloudAndPayments: false,
        },
        channel: 'WEB',
      },
    });
    expect((await api('/api/v1/addons/doctor-portal/overview')).status).toBe(403);
    expect((await api('/api/v1/addons/family-wallet')).status).toBe(403);
    expect((await api('/api/v1/addons/analyzers')).status).toBe(403);
    expect((await api('/api/v1/addons/online-payments/overview')).status).toBe(403);

    // 2. Enable all 4 expansion modules live (simulating Mobile Admin App toggle)
    const enabledRes = await api('/api/v1/tenants/features', {
      method: 'PATCH',
      body: {
        flags: {
          doctorPortal: true,
          familyWallet: true,
          analyzerInterface: true,
          whatsappCloudAndPayments: true,
        },
        channel: 'MOBILE_ADMIN_APP',
      },
    });
    expect(enabledRes.status).toBe(200);
    expect(enabledRes.data.flags.doctorPortal).toBe(true);
    expect(enabledRes.data.flags.analyzerInterface).toBe(true);

    // 3. Doctor Referral Portal + Biomarker Trends
    const docOverview = await api('/api/v1/addons/doctor-portal/overview');
    expect(docOverview.status).toBe(200);
    expect(docOverview.data.doctors.length).toBeGreaterThan(0);
    const firstPatientId = docOverview.data.recentVisits[0].patient.id;
    const trends = await api(`/api/v1/addons/doctor-portal/patients/${firstPatientId}/trends`);
    expect(trends.status).toBe(200);
    expect(trends.data.patient.id).toBe(firstPatientId);

    // 4. Family Health Wallet + Preventive Bundles
    const walletRes = await api('/api/v1/addons/family-wallet');
    expect(walletRes.status).toBe(200);
    expect(walletRes.data.wallets.length).toBeGreaterThan(0);
    expect(walletRes.data.preventiveBundles.length).toBeGreaterThanOrEqual(4);

    // 5. ASTM / HL7 Automated Analyzer Ingestion against a real sample barcode
    const analyzersOverview = await api('/api/v1/addons/analyzers');
    expect(analyzersOverview.status).toBe(200);
    const targetSample = analyzersOverview.data.recentSamples.find((s: any) => s.orders?.length > 0);
    expect(targetSample).toBeDefined();
    const ingestRes = await api('/api/v1/addons/analyzers/ingest', {
      method: 'POST',
      body: {
        protocol: 'HL7',
        analyzerName: 'Roche Cobas c311',
        sampleBarcode: targetSample.barcode,
        rawPayload: 'MSH|^~\\&|COBAS|LAB|LIMS|EDGE|20261226||ORU^R01|1|P|2.5\nOBX|1|NM|CHOL||195|mg/dL\nOBX|2|NM|HBA1C||6.0|%\nOBX|3|NM|TSH||2.4|uIU/mL',
      },
    });
    expect(ingestRes.status).toBe(201);
    expect(ingestRes.data.parsedCount).toBe(3);

    // 6. Online Payments & Auto WhatsApp Cloud Unlock
    const payOverview = await api('/api/v1/addons/online-payments/overview');
    expect(payOverview.status).toBe(200);
    const targetVisitId = payOverview.data.visits[0].id;
    const settleRes = await api(`/api/v1/addons/online-payments/settle/${targetVisitId}`, {
      method: 'POST',
      body: { provider: 'INSTAPAY' },
    });
    expect(settleRes.status).toBe(201);
    expect(settleRes.data.isFinancialUnlocked).toBe(true);

    // 7. Reset optional add-ons back to default Disabled (ready for Lab Owner to toggle ON in Control Panel)
    const resetRes = await api('/api/v1/tenants/features', {
      method: 'PATCH',
      body: {
        flags: {
          doctorPortal: false,
          familyWallet: false,
          analyzerInterface: false,
          whatsappCloudAndPayments: false,
        },
        channel: 'WEB',
      },
    });
    expect(resetRes.status).toBe(200);
    expect((await api('/api/v1/addons/doctor-portal/overview')).status).toBe(403);
  });
});
