'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { useLims } from '@/context/LimsContext';
import { apiRequest } from '@/lib/api';

export default function NotificationsPage() {
  const { liveVersion, features } = useLims();
  const [logs, setLogs] = useState<any[]>([]);
  const [visits, setVisits] = useState<any[]>([]);
  const [recalls, setRecalls] = useState<any[]>([]);
  const [waPreview, setWaPreview] = useState<{ link: string; message: string; label: string } | null>(null);

  async function load() {
    const [n, v, r] = await Promise.all([
      apiRequest('/api/v1/notifications'),
      apiRequest('/api/v1/visits'),
      features.chronicRecallEngine ? apiRequest('/api/v1/analytics/recalls').catch(() => []) : Promise.resolve([]),
    ]);
    setLogs(n ?? []);
    setVisits(v ?? []);
    setRecalls(r ?? []);
  }

  useEffect(() => {
    load().catch(() => {});
  }, [liveVersion, features.chronicRecallEngine]);

  async function sendWhatsApp(visitId: string, kind: 'result' | 'invoice') {
    const endpoint =
      kind === 'invoice'
        ? `/api/v1/notifications/send-invoice/${visitId}`
        : `/api/v1/notifications/send-result/${visitId}`;
    const res = await apiRequest(endpoint, {
      method: 'POST',
      body: { channel: 'WHATSAPP' },
    });
    setWaPreview({
      link: res.whatsappDeepLink,
      message: res.messageBody,
      label: kind === 'invoice' ? 'فاتورة الحجز وتعليمات التحضير' : 'التقرير الطبي المعتمد ورابط QR',
    });
    load();
  }

  return (
    <AppShell title="مركز واتساب الاحترافي ومحرك متابعة المرضى المزمنين (Patient Recall)">
      <div className="space-y-5">
        {/* Top Banner: Template Customization Shortcut */}
        <div className="bg-surface border border-line rounded-xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-sm">إرسال الفواتير والتقارير الطبية عبر واتساب بضغطة واحدة</h2>
            <p className="text-xs text-muted mt-0.5">
              كل مريض مسجل برقم موبايله — يمكنك تعديل صيغة رسائل الفاتورة والتقرير واللوجو من استوديو التنسيق
            </p>
          </div>
          <Link
            href="/report-designer"
            className="px-3.5 py-2 rounded-lg bg-brand text-white text-xs font-bold hover:bg-brand-hover"
          >
            تعديل قوالب واتساب وتنسيق التقرير ←
          </Link>
        </div>

        {/* Ready WhatsApp Message Preview Banner */}
        {waPreview && (
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-xs space-y-2">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <span className="font-bold text-emerald-700 dark:text-emerald-300">
                ✓ تم تجهيز وتسجيل رسالة واتساب ({waPreview.label})
              </span>
              <a
                href={waPreview.link}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
              >
                فتح وإرسال عبر واتساب الآن ↗
              </a>
            </div>
            <pre className="whitespace-pre-wrap font-sans bg-surface/80 p-3 rounded-lg border border-line text-[12px] leading-relaxed">
              {waPreview.message}
            </pre>
          </div>
        )}

        {/* Innovative Chronic Patient Recall & Follow-Up Engine (Feature-Flag Controlled) */}
        {features.chronicRecallEngine ? (
        <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-sm text-brand">
                محرك استعادة ومتابعة المرضى المزمنين الذكي (Chronic Patient Recall Engine)
              </h2>
              <p className="text-xs text-muted">
                يرصد تلقائياً مرضى السكر التراكمي HbA1c، فيتامين د، الغدة TSH، الدهون والأنيميا ويجهز تذكير متابعة دوري عبر واتساب لزيادة ولاء العملاء وإيرادات المعمل المتكررة
              </p>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full bg-brand-soft text-brand font-bold">
              {recalls.length} مريض مؤهل للمتابعة
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {recalls.map((r) => (
              <div
                key={r.id}
                className={`p-3 rounded-xl border text-xs space-y-2 ${
                  r.priority === 'HIGH_ABNORMAL'
                    ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800'
                    : 'bg-elevated border-line'
                }`}
              >
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <div className="font-bold text-sm">{r.patientNameAr}</div>
                    <div className="font-mono text-muted">{r.phone}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      r.priority === 'HIGH_ABNORMAL'
                        ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/50 dark:text-orange-200'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                    }`}
                  >
                    {r.priority === 'HIGH_ABNORMAL' ? 'أولوية (نتيجة غير طبيعية)' : 'متابعة دورية'}
                  </span>
                </div>
                <div className="space-y-0.5 text-[11px]">
                  <div>
                    <strong>التحليل:</strong> {r.testNameAr} ({r.testCode}) — آخر قيمة: <strong>{r.lastSummary}</strong>
                  </div>
                  <div className="text-muted">{r.reasonAr}</div>
                  <div>
                    <strong>موعد الإعادة المقترح:</strong>{' '}
                    <span className="font-mono">{new Date(r.recommendedFollowUpDate).toISOString().slice(0, 10)}</span>
                  </div>
                </div>
                <a
                  href={r.whatsappRecallLink}
                  target="_blank"
                  rel="noreferrer"
                  className="block text-center py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  إرسال تذكير متابعة + خصم 10% واتساب ↗
                </a>
              </div>
            ))}
            {recalls.length === 0 && (
              <div className="col-span-full py-6 text-center text-xs text-muted">
                لا توجد حالات متابعة دورية مسجلة بعد — ستظهر تلقائياً عند تسجيل تحاليل HbA1c أو Vitamin D أو TSH أو Lipid
              </div>
            )}
          </div>
        </div>
        ) : (
        <div className="bg-surface border border-line rounded-xl p-4 shadow-sm flex flex-wrap justify-between items-center gap-2 text-xs">
          <span className="text-muted">محرك استعادة ومتابعة المرضى المزمنين (Patient Recall) غير مُفعّل حالياً من لوحة التحكم.</span>
          <Link href="/features" className="text-brand font-bold underline">تفعيل من إدارة الميزات ←</Link>
        </div>
        )}

        {/* Direct Visit Dispatch & History Logs */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
            <h2 className="font-bold text-sm">إرسال فوري عبر واتساب (الفاتورة أو التقرير الطبي)</h2>
            <div className="divide-y divide-line text-xs max-h-[420px] overflow-y-auto">
              {visits.slice(0, 20).map((v) => (
                <div key={v.id} className="py-2.5 flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <div className="font-bold">{v.patient?.fullNameAr}</div>
                    <div className="text-muted font-mono">
                      {v.visitNumber} • {v.patient?.phone}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => sendWhatsApp(v.id, 'invoice')}
                      className="px-2.5 py-1.5 rounded-lg bg-elevated border border-line hover:border-brand font-bold"
                    >
                      إرسال فاتورة
                    </button>
                    <button
                      type="button"
                      onClick={() => sendWhatsApp(v.id, 'result')}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                    >
                      إرسال التقرير واتساب
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
            <h2 className="font-bold text-sm">سجل تسليم الفواتير والتقارير عبر واتساب ({logs.length})</h2>
            <div className="divide-y divide-line text-xs max-h-[420px] overflow-y-auto">
              {logs.map((l) => (
                <div key={l.id} className="py-2.5 space-y-1">
                  <div className="flex justify-between font-bold">
                    <span className="text-brand font-mono">[{l.channel}] {l.recipient}</span>
                    <span className="text-emerald-600">{l.status}</span>
                  </div>
                  <p className="text-muted whitespace-pre-line line-clamp-3">{l.messageBody}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
