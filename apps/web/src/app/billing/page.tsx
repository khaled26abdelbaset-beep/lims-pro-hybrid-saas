'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { useLims } from '@/context/LimsContext';
import { apiRequest } from '@/lib/api';

export default function BillingPage() {
  const { liveVersion } = useLims();
  const [shifts, setShifts] = useState<any[]>([]);
  const [approvals, setApprovals] = useState<any[]>([]);
  const [expDesc, setExpDesc] = useState('');
  const [expAmt, setExpAmt] = useState('120');

  async function load() {
    const [s, a] = await Promise.all([
      apiRequest('/api/v1/billing/shifts'),
      apiRequest('/api/v1/billing/approvals'),
    ]);
    setShifts(s);
    setApprovals(a);
  }

  useEffect(() => {
    load().catch(() => {});
  }, [liveVersion]);

  async function addExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!expDesc) return;
    await apiRequest('/api/v1/billing/expenses', { method: 'POST', body: { category: 'PETTY_CASH', description: expDesc, amount: Number(expAmt) } });
    setExpDesc('');
    load();
  }

  return (
    <AppShell title="الخزينة والورديات (Z-Report) والمصروفات والموافقات الفورية">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="font-bold text-sm">الورديات والخزينة</h2>
            <button onClick={() => apiRequest('/api/v1/billing/shifts/open', { method: 'POST', body: { openingBalance: 1000 } }).then(load)} className="px-3 py-1.5 rounded-lg bg-brand text-white text-xs font-bold">
              + فتح وردية جديدة
            </button>
          </div>
          <div className="divide-y divide-line text-xs">
            {shifts.map((sh) => (
              <div key={sh.id} className="py-3 flex flex-wrap justify-between items-center gap-2">
                <div>
                  <div className="font-bold">{sh.cashier?.fullNameAr} — {sh.branch?.nameAr}</div>
                  <div className="text-muted tabular-nums">
                    الافتتاحي: {sh.openingBalance} ج.م • المتوقع: <strong>{sh.expectedCash} ج.م</strong> • الحالة: <strong>{sh.status}</strong>
                  </div>
                </div>
                {sh.status === 'OPEN' && (
                  <button
                    onClick={() => apiRequest(`/api/v1/billing/shifts/${sh.id}/close`, { method: 'POST', body: { countedCash: sh.expectedCash } }).then(load)}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold"
                  >
                    إغلاق ومطابقة Z-Report
                  </button>
                )}
              </div>
            ))}
          </div>

          <form onSubmit={addExpense} className="pt-3 border-t border-line flex gap-2 text-xs">
            <input value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="بند مصروف يومي (مثلاً: ورق طباعة / كهرباء)..." className="flex-1 px-3 py-2 rounded-lg bg-elevated border border-line" />
            <input type="number" value={expAmt} onChange={(e) => setExpAmt(e.target.value)} className="w-24 px-2.5 py-2 rounded-lg bg-elevated border border-line tabular-nums" />
            <button type="submit" className="px-3 py-2 rounded-lg bg-elevated border border-line hover:border-brand font-bold">تسجيل مصروف</button>
          </form>
        </div>

        <div className="lg:col-span-5 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-sm">سجل طلبات الموافقة (ويب + تطبيق الموبايل)</h2>
          <div className="divide-y divide-line text-xs">
            {approvals.map((req) => (
              <div key={req.id} className="py-2.5 space-y-1.5">
                <div className="flex justify-between font-bold">
                  <span>{req.titleAr}</span>
                  <span className="text-brand">{req.status}</span>
                </div>
                <div className="text-muted">{req.details?.reason} {req.decidedVia ? `• عبر: ${req.decidedVia}` : ''}</div>
                {req.status === 'PENDING' && (
                  <div className="flex gap-1.5">
                    <button onClick={() => apiRequest(`/api/v1/billing/approvals/${req.id}/decide`, { method: 'POST', body: { decision: 'APPROVED', channel: 'WEB_CONTROL_PANEL' } }).then(load)} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold">موافقة ✓</button>
                    <button onClick={() => apiRequest(`/api/v1/billing/approvals/${req.id}/decide`, { method: 'POST', body: { decision: 'REJECTED', channel: 'WEB_CONTROL_PANEL' } }).then(load)} className="px-2.5 py-1 rounded bg-red-600 text-white font-bold">رفض ✕</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
