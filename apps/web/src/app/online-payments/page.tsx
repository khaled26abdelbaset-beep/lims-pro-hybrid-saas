'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { useLims } from '@/context/LimsContext';
import { apiRequest } from '@/lib/api';

export default function OnlinePaymentsPage() {
  const { features, liveVersion } = useLims();
  const [config, setConfig] = useState<any>({
    paymobEnabled: true,
    fawryEnabled: true,
    instapayEnabled: true,
    instapayHandle: 'alnoorlab@instapay',
    whatsappCloudAutoSend: true,
    whatsappPhoneNumberId: 'WA-CLOUD-DEMO-01',
  });
  const [visits, setVisits] = useState<any[]>([]);
  const [feedback, setFeedback] = useState('');

  async function load() {
    const res = await apiRequest('/api/v1/addons/online-payments/overview');
    if (res?.config) setConfig(res.config);
    setVisits(res?.visits ?? []);
  }

  useEffect(() => {
    if (!features.whatsappCloudAndPayments) return;
    load().catch(() => {});
  }, [features.whatsappCloudAndPayments, liveVersion]);

  async function saveConfig() {
    await apiRequest('/api/v1/addons/online-payments/config', { method: 'PATCH', body: config });
    setFeedback('✓ تم حفظ إعدادات بوابات الدفع الإلكتروني وواتساب التلقائي!');
  }

  async function settleVisit(visitId: string, provider: 'PAYMOB' | 'FAWRY' | 'INSTAPAY') {
    const res = await apiRequest(`/api/v1/addons/online-payments/settle/${visitId}`, {
      method: 'POST',
      body: { provider },
    });
    setFeedback(
      `✓ تم تأكيد السداد عبر ${res.provider} (${res.amountSettled} ج.م — مرجع ${res.referenceNo}) وفتح التقرير وإرساله عبر واتساب تلقائياً!`,
    );
    load();
  }

  if (!features.whatsappCloudAndPayments) {
    return (
      <AppShell title="واتساب التلقائي وبوابة الدفع الإلكتروني">
        <div className="bg-surface border border-line rounded-xl p-8 text-center space-y-3 max-w-lg mx-auto mt-10">
          <h2 className="font-extrabold text-base">ميزة "واتساب التلقائي والدفع الإلكتروني" غير مفعّلة حالياً</h2>
          <p className="text-xs text-muted">يمكنك تفعيلها في أي وقت بضغطة واحدة من لوحة التحكم بالميزات.</p>
          <Link href="/features" className="inline-block px-4 py-2 rounded-lg bg-brand text-white text-xs font-bold">
            الانتقال إلى إدارة الميزات (تفعيل / تعطيل) ←
          </Link>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="واتساب Business التلقائي والدفع الإلكتروني (Paymob / Fawry / InstaPay)">
      <div className="space-y-5">
        {feedback && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
            {feedback}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3 text-xs">
            <h2 className="font-bold text-sm">إعدادات بوابات الدفع الإلكتروني و WhatsApp Cloud API</h2>
            {[
              { key: 'paymobEnabled', label: 'تفعيل بوابة Paymob (بطاقات بنكية / محافظ إلكترونية)' },
              { key: 'fawryEnabled', label: 'تفعيل كود دفع فوري (FawryPay Reference Code)' },
              { key: 'instapayEnabled', label: 'تفعيل التحويل الفوري إنستاباي (InstaPay)' },
              { key: 'whatsappCloudAutoSend', label: 'إرسال التقرير الطبي PDF تلقائياً عبر WhatsApp Cloud فور السداد' },
            ].map((item) => (
              <label key={item.key} className="flex items-center justify-between p-2.5 rounded-lg bg-elevated border border-line cursor-pointer">
                <span className="font-bold">{item.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(config[item.key])}
                  onChange={(e) => setConfig({ ...config, [item.key]: e.target.checked })}
                  className="w-4 h-4 accent-brand"
                />
              </label>
            ))}

            <label className="block space-y-1">
              <span className="font-bold">عنوان InstaPay للمعمل</span>
              <input
                dir="ltr"
                value={config.instapayHandle ?? ''}
                onChange={(e) => setConfig({ ...config, instapayHandle: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-elevated border border-line font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-bold">WhatsApp Cloud Phone Number ID</span>
              <input
                dir="ltr"
                value={config.whatsappPhoneNumberId ?? ''}
                onChange={(e) => setConfig({ ...config, whatsappPhoneNumberId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-elevated border border-line font-mono"
              />
            </label>
            <button type="button" onClick={saveConfig} className="w-full py-2 rounded-lg bg-brand text-white font-bold">
              حفظ إعدادات الربط الإلكتروني ✓
            </button>
          </div>

          <div className="lg:col-span-7 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3 text-xs">
            <h2 className="font-bold text-sm">روابط السداد الأونلاين وفتح التقرير التلقائي ({visits.length})</h2>
            <div className="divide-y divide-line max-h-[460px] overflow-y-auto">
              {visits.map((v) => (
                <div key={v.id} className="py-2.5 flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <div className="font-bold">{v.patientNameAr}</div>
                    <div className="text-muted font-mono">
                      {v.visitNumber} • {v.phone} • المتبقي: <strong>{v.remainingDue} ج.م</strong>
                    </div>
                  </div>
                  {v.isUnlocked ? (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                      خالص ومفتوح ✓
                    </span>
                  ) : (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => settleVisit(v.id, 'PAYMOB')}
                        className="px-2.5 py-1.5 rounded-lg bg-brand text-white font-bold"
                      >
                        تأكيد Paymob
                      </button>
                      <button
                        type="button"
                        onClick={() => settleVisit(v.id, 'INSTAPAY')}
                        className="px-2.5 py-1.5 rounded-lg bg-sky-600 text-white font-bold"
                      >
                        InstaPay
                      </button>
                      <button
                        type="button"
                        onClick={() => settleVisit(v.id, 'FAWRY')}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-600 text-white font-bold"
                      >
                        Fawry
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
