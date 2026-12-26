'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { useLims } from '@/context/LimsContext';
import { apiRequest } from '@/lib/api';

export default function FamilyWalletPage() {
  const { features, liveVersion } = useLims();
  const [data, setData] = useState<{ wallets: any[]; preventiveBundles: any[] } | null>(null);
  const [patients, setPatients] = useState<any[]>([]);
  const [linkForm, setLinkForm] = useState({ patientId: '', familyPhone: '', relationAr: 'ابن / ابنة' });
  const [feedback, setFeedback] = useState('');

  async function load() {
    const [w, p] = await Promise.all([
      apiRequest('/api/v1/addons/family-wallet'),
      apiRequest('/api/v1/patients'),
    ]);
    setData(w);
    setPatients(p ?? []);
  }

  useEffect(() => {
    if (!features.familyWallet) return;
    load().catch(() => {});
  }, [features.familyWallet, liveVersion]);

  async function handleLink(e: React.FormEvent) {
    e.preventDefault();
    if (!linkForm.patientId || !linkForm.familyPhone) return;
    await apiRequest('/api/v1/addons/family-wallet/link', { method: 'POST', body: linkForm });
    setFeedback('✓ تم ربط فرد الأسرة بمحفظة العائلة بنجاح!');
    setLinkForm({ patientId: '', familyPhone: '', relationAr: 'ابن / ابنة' });
    load();
  }

  if (!features.familyWallet) {
    return (
      <AppShell title="محفظة العائلة والباقات الوقائية">
        <div className="bg-surface border border-line rounded-xl p-8 text-center space-y-3 max-w-lg mx-auto mt-10">
          <h2 className="font-extrabold text-base">ميزة "محفظة العائلة والباقات الوقائية" غير مفعّلة حالياً</h2>
          <p className="text-xs text-muted">يمكنك تفعيلها في أي وقت بضغطة واحدة من لوحة التحكم بالميزات.</p>
          <Link href="/features" className="inline-block px-4 py-2 rounded-lg bg-brand text-white text-xs font-bold">
            الانتقال إلى إدارة الميزات (تفعيل / تعطيل) ←
          </Link>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="محفظة العائلة والباقات الوقائية والموسمية (Family Health Wallet)">
      <div className="space-y-5">
        {/* Link Family Member Form */}
        <form onSubmit={handleLink} className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-sm">ربط فرد جديد بمحفظة العائلة (رقم موبايل موحد للأسرة)</h2>
          {feedback && (
            <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
              {feedback}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 text-xs">
            <select
              required
              value={linkForm.patientId}
              onChange={(e) => setLinkForm({ ...linkForm, patientId: e.target.value })}
              className="px-3 py-2 rounded-lg bg-elevated border border-line"
            >
              <option value="">اختر ملف المريض...</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullNameAr} ({p.phone})
                </option>
              ))}
            </select>
            <input
              required
              placeholder="رقم موبايل رب الأسرة الموحد (010...)"
              value={linkForm.familyPhone}
              onChange={(e) => setLinkForm({ ...linkForm, familyPhone: e.target.value })}
              className="px-3 py-2 rounded-lg bg-elevated border border-line font-mono"
            />
            <input
              required
              placeholder="صلة القرابة (زوجة / ابن / والد...)"
              value={linkForm.relationAr}
              onChange={(e) => setLinkForm({ ...linkForm, relationAr: e.target.value })}
              className="px-3 py-2 rounded-lg bg-elevated border border-line"
            />
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand text-white font-bold">
              ربط بالمحفظة العائلية ✓
            </button>
          </div>
        </form>

        {/* Seasonal & Preventive Bundles */}
        <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-sm">الباقات الوقائية والموسمية الجاهزة للتسويق للعملاء</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {(data?.preventiveBundles ?? []).map((b) => (
              <div key={b.code} className="p-3.5 rounded-xl bg-elevated border border-line space-y-2 flex flex-col justify-between">
                <div className="space-y-1">
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-soft text-brand font-bold">
                    خصم {b.discountPct}% • {b.targetAr}
                  </span>
                  <div className="font-extrabold text-sm">{b.nameAr}</div>
                  <div className="text-[11px] text-muted font-mono">{b.tests.join(' • ')}</div>
                </div>
                <div className="pt-2 border-t border-line flex justify-between items-center">
                  <span className="font-extrabold text-brand text-sm">{b.priceEgp} ج.م</span>
                  <Link href="/reception" className="text-[11px] font-bold underline">حجز في الاستقبال</Link>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Grouped Family Wallets */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(data?.wallets ?? []).map((w) => (
            <div key={w.familyPhone} className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-2.5 text-xs">
              <div className="flex justify-between items-center border-b border-line pb-2">
                <div>
                  <div className="font-extrabold text-sm">ملف أسرة: {w.headNameAr}</div>
                  <div className="font-mono text-muted">الموبايل الموحد: {w.familyPhone}</div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-brand-soft text-brand font-bold">
                  {w.members.length} أفراد
                </span>
              </div>
              <div className="divide-y divide-line">
                {w.members.map((m: any) => (
                  <div key={m.id} className="py-2 flex justify-between items-center">
                    <div>
                      <span className="font-bold">{m.fullNameAr}</span>{' '}
                      <span className="text-muted">({m.relationAr} • {m.ageLabelAr})</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        m.annualCheckupDue ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {m.annualCheckupDue ? 'يستحق فحص سنوي' : `${m.visitsCount} زيارة`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
