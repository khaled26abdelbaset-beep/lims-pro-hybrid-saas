'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { useLims } from '@/context/LimsContext';
import { apiRequest } from '@/lib/api';

export default function ContractsPage() {
  const { liveVersion } = useLims();
  const [contracts, setContracts] = useState<any[]>([]);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [outsourceLabs, setOutsourceLabs] = useState<any[]>([]);
  const [claimView, setClaimView] = useState<any>(null);
  const [newContract, setNewContract] = useState({ code: '', nameAr: '', entityType: 'INSURANCE', discountPct: 20, patientCopayPct: 20 });

  async function load() {
    const [c, d, o] = await Promise.all([
      apiRequest('/api/v1/contracts'),
      apiRequest('/api/v1/doctors'),
      apiRequest('/api/v1/outsource/labs'),
    ]);
    setContracts(c);
    setDoctors(d);
    setOutsourceLabs(o);
  }

  useEffect(() => {
    load().catch(() => {});
  }, [liveVersion]);

  async function addContract(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/api/v1/contracts', { method: 'POST', body: newContract });
    setNewContract({ code: '', nameAr: '', entityType: 'INSURANCE', discountPct: 20, patientCopayPct: 20 });
    load();
  }

  return (
    <AppShell title="التعاقدات والتأمين والمطالبات + الأطباء المحوّلون + المعامل الخارجية">
      <div className="space-y-5">
        {/* Contracts & Monthly Claims */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
            <h2 className="font-bold text-sm">جهات التعاقد والتأمين الطبي والمطالبات ({contracts.length})</h2>
            <div className="divide-y divide-line text-xs">
              {contracts.map((c) => (
                <div key={c.id} className="py-3 flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <div className="font-bold text-sm">{c.nameAr} <span className="font-mono text-xs text-brand">({c.code})</span></div>
                    <div className="text-muted">النوع: {c.entityType} • خصم التعاقد: <strong>{c.discountPct}%</strong> • نسبة تحمل المريض: <strong>{c.patientCopayPct}%</strong> • زيارات: {c.visitsCount}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-brand tabular-nums">مطالبة: {c.totalClaimAmount} ج.م</span>
                    <button
                      onClick={() => apiRequest(`/api/v1/contracts/${c.id}/claim`).then(setClaimView)}
                      className="px-3 py-1.5 rounded-lg bg-elevated border border-line hover:border-brand font-bold"
                    >
                      كشف المطالبة الشهرية
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {claimView && (
              <div className="p-3 rounded-xl bg-brand-soft/40 border border-brand/30 text-xs space-y-1">
                <div className="font-bold text-brand">كشف مطالبة: {claimView.contract.nameAr}</div>
                <div>عدد الزيارات: <strong>{claimView.summary.visitsCount}</strong> • إجمالي قبل الخصم: {claimView.summary.totalSubtotal} ج.م • حصة المريض: {claimView.summary.totalPatientShare} ج.م • <strong>صافي المطالبة على الجهة: {claimView.summary.totalContractClaim} ج.م</strong></div>
              </div>
            )}
          </div>

          <form onSubmit={addContract} className="lg:col-span-4 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-2.5 text-xs">
            <h3 className="font-bold text-sm">+ إضافة جهة تعاقد جديدة</h3>
            <input required placeholder="كود الجهة (مثلاً: METLIFE)" value={newContract.code} onChange={(e) => setNewContract({ ...newContract, code: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-elevated border border-line font-mono" />
            <input required placeholder="اسم الجهة بالعربي *" value={newContract.nameAr} onChange={(e) => setNewContract({ ...newContract, nameAr: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-elevated border border-line" />
            <select value={newContract.entityType} onChange={(e) => setNewContract({ ...newContract, entityType: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-elevated border border-line">
              <option value="INSURANCE">شركة تأمين طبي</option>
              <option value="COMPANY">شركة / بنك</option>
              <option value="SYNDICATE">نقابة مهنية</option>
              <option value="HOSPITAL">مستشفى / عيادة</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-muted">خصم %<input type="number" value={newContract.discountPct} onChange={(e) => setNewContract({ ...newContract, discountPct: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 rounded bg-elevated border border-line text-ink" /></label>
              <label className="text-muted">تحمل المريض %<input type="number" value={newContract.patientCopayPct} onChange={(e) => setNewContract({ ...newContract, patientCopayPct: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 rounded bg-elevated border border-line text-ink" /></label>
            </div>
            <button type="submit" className="w-full py-2 rounded-lg bg-brand text-white font-bold">حفظ التعاقد</button>
          </form>
        </div>

        {/* Referring Doctors & Outsource Labs */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-2">
            <h2 className="font-bold text-sm">الأطباء المحوّلون والعمولات ({doctors.length})</h2>
            <div className="divide-y divide-line text-xs">
              {doctors.map((d) => (
                <div key={d.id} className="py-2.5 flex justify-between items-center">
                  <div>
                    <div className="font-bold">{d.nameAr}</div>
                    <div className="text-muted">{d.specialtyAr} • {d.clinicAddress}</div>
                  </div>
                  <div className="text-left tabular-nums">
                    <div className="font-bold text-brand">{d.referralsCount} تحويل • {d.referredRevenue} ج.م</div>
                    <div className="text-muted">عمولة ({d.commissionPct}%): {d.estimatedCommission} ج.م</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-2">
            <h2 className="font-bold text-sm">المعامل الخارجية والتحاليل المرسلة (Outsource / Lab-to-Lab)</h2>
            <div className="divide-y divide-line text-xs">
              {outsourceLabs.map((l) => (
                <div key={l.id} className="py-2.5 flex justify-between items-center">
                  <div>
                    <div className="font-bold">{l.nameAr} <span className="font-mono text-muted">({l.code})</span></div>
                    <div className="text-muted">{l.address} • {l.phone}</div>
                  </div>
                  <div className="text-left tabular-nums">
                    <div className="font-bold text-brand">متوسط التكلفة: {l.defaultCost} ج.م</div>
                    <div className="text-muted">إرساليات: {l.orders?.length ?? 0}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
