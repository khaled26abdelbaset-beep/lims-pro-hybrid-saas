'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { useLims } from '@/context/LimsContext';
import { apiRequest } from '@/lib/api';

export default function HomeVisitsPage() {
  const { liveVersion } = useLims();
  const [visits, setVisits] = useState<any[]>([]);
  const [form, setForm] = useState({
    patientNameAr: '',
    phone: '',
    address: '',
    scheduledDate: new Date().toISOString().slice(0, 10),
    timeSlot: '09:00 - 11:00',
    requestedTestCodes: 'CBC, HBA1C, LIPID',
    visitFee: 150,
    notes: '',
  });

  async function load() {
    setVisits(await apiRequest('/api/v1/home-visits'));
  }

  useEffect(() => {
    load().catch(() => {});
  }, [liveVersion]);

  async function createVisit(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/api/v1/home-visits', {
      method: 'POST',
      body: {
        ...form,
        requestedTestCodes: form.requestedTestCodes.split(',').map((s) => s.trim()).filter(Boolean),
      },
    });
    setForm({ ...form, patientNameAr: '', phone: '', address: '', notes: '' });
    load();
  }

  async function updateStatus(id: string, status: string) {
    await apiRequest(`/api/v1/home-visits/${id}/status`, { method: 'PATCH', body: { status } });
    load();
  }

  return (
    <AppShell title="الزيارات المنزلية وسحب العينات الخارجي (Home Visits Dispatch)">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form onSubmit={createVisit} className="lg:col-span-4 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3 text-xs">
          <h2 className="font-bold text-sm">حجز زيارة منزلية جديدة</h2>
          <input required placeholder="اسم المريض *" value={form.patientNameAr} onChange={(e) => setForm({ ...form, patientNameAr: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-elevated border border-line" />
          <input required placeholder="رقم الهاتف *" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-elevated border border-line" />
          <input required placeholder="العنوان التفصيلي *" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-elevated border border-line" />
          <div className="grid grid-cols-2 gap-2">
            <input type="date" value={form.scheduledDate} onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })} className="px-2.5 py-2 rounded-lg bg-elevated border border-line" />
            <select value={form.timeSlot} onChange={(e) => setForm({ ...form, timeSlot: e.target.value })} className="px-2.5 py-2 rounded-lg bg-elevated border border-line">
              <option>09:00 - 11:00</option>
              <option>11:00 - 13:00</option>
              <option>13:00 - 15:00</option>
              <option>17:00 - 19:00</option>
            </select>
          </div>
          <input placeholder="التحاليل المطلوبة (CBC, TSH...)" value={form.requestedTestCodes} onChange={(e) => setForm({ ...form, requestedTestCodes: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-elevated border border-line font-mono" />
          <input type="number" placeholder="رسوم الزيارة المنزلية (ج.م)" value={form.visitFee} onChange={(e) => setForm({ ...form, visitFee: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg bg-elevated border border-line tabular-nums" />
          <input placeholder="ملاحظات التحضير / الصيام" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-elevated border border-line" />
          <button type="submit" className="w-full py-2.5 rounded-lg bg-brand text-white font-bold">تأكيد حجز الزيارة وتوجيه الفني</button>
        </form>

        <div className="lg:col-span-8 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-sm">جدول الزيارات المنزلية الحي ({visits.length})</h2>
          <div className="divide-y divide-line">
            {visits.map((hv) => (
              <div key={hv.id} className="py-3 flex flex-wrap justify-between items-start gap-3 text-xs">
                <div className="space-y-1">
                  <div className="font-bold text-sm">{hv.patientNameAr} <span className="font-mono text-muted">({hv.phone})</span></div>
                  <div className="text-muted">{hv.address} • الموعد: <strong>{new Date(hv.scheduledDate).toLocaleDateString('ar-EG')} ({hv.timeSlot})</strong></div>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="px-2 py-0.5 rounded bg-brand-soft text-brand font-bold">{hv.assignedPhlebName}</span>
                    <span className="px-2 py-0.5 rounded bg-elevated border border-line tabular-nums">رسوم: {hv.visitFee} ج.م</span>
                    {(Array.isArray(hv.requestedTestCodes) ? hv.requestedTestCodes : []).map((c: string) => (
                      <span key={c} className="px-1.5 py-0.5 rounded bg-elevated font-mono">{c}</span>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 items-center">
                  <span className="px-2.5 py-1 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300 font-bold">{hv.status}</span>
                  {hv.status === 'SCHEDULED' && <button onClick={() => updateStatus(hv.id, 'EN_ROUTE')} className="px-2.5 py-1 rounded bg-amber-600 text-white font-bold">في الطريق</button>}
                  {hv.status === 'EN_ROUTE' && <button onClick={() => updateStatus(hv.id, 'COLLECTED')} className="px-2.5 py-1 rounded bg-brand text-white font-bold">تم السحب</button>}
                  {hv.status === 'COLLECTED' && <button onClick={() => updateStatus(hv.id, 'DELIVERED_TO_LAB')} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold">استلام بالمعمل ✓</button>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
