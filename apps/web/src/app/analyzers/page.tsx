'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { useLims } from '@/context/LimsContext';
import { apiRequest } from '@/lib/api';

export default function AnalyzersPage() {
  const { features, liveVersion } = useLims();
  const [data, setData] = useState<{ analyzers: any[]; recentSamples: any[]; ingestionLogs: any[] } | null>(null);
  const [protocol, setProtocol] = useState<'HL7' | 'ASTM'>('HL7');
  const [analyzerName, setAnalyzerName] = useState('Roche Cobas c311 / e411');
  const [sampleBarcode, setSampleBarcode] = useState('');
  const [rawPayload, setRawPayload] = useState(
    'MSH|^~\\&|COBAS_C311|LAB|LIMS_PRO|EDGE|202612261100||ORU^R01|MSG01|P|2.5\nOBX|1|NM|CHOL||198|mg/dL\nOBX|2|NM|TG||142|mg/dL\nOBX|3|NM|HDL||52|mg/dL\nOBX|4|NM|HBA1C||6.1|%',
  );
  const [resultMsg, setResultMsg] = useState('');

  async function load() {
    const res = await apiRequest('/api/v1/addons/analyzers');
    setData(res);
    if (!sampleBarcode && res?.recentSamples?.[0]?.barcode) {
      setSampleBarcode(res.recentSamples[0].barcode);
    }
  }

  useEffect(() => {
    if (!features.analyzerInterface) return;
    load().catch(() => {});
  }, [features.analyzerInterface, liveVersion]);

  async function handleIngest(e: React.FormEvent) {
    e.preventDefault();
    setResultMsg('');
    try {
      const res = await apiRequest('/api/v1/addons/analyzers/ingest', {
        method: 'POST',
        body: { protocol, analyzerName, sampleBarcode, rawPayload },
      });
      setResultMsg(
        `✓ تم استقبال رسالة ${res.protocol} بنجاح: قراءة ${res.parsedCount} مؤشر ومطابقة وحفظ ${res.matchedAndSavedCount} نتيجة تلقائياً في قاعدة البيانات!`,
      );
      load();
    } catch (err: any) {
      setResultMsg(`⚠️ ${err?.message ?? 'تعذّر استقبال الرسالة'}`);
    }
  }

  if (!features.analyzerInterface) {
    return (
      <AppShell title="الربط التلقائي مع أجهزة المعمل (ASTM / HL7)">
        <div className="bg-surface border border-line rounded-xl p-8 text-center space-y-3 max-w-lg mx-auto mt-10">
          <h2 className="font-extrabold text-base">ميزة "ربط أجهزة المعمل ASTM / HL7" غير مفعّلة حالياً</h2>
          <p className="text-xs text-muted">يمكنك تفعيلها في أي وقت بضغطة واحدة من لوحة التحكم بالميزات.</p>
          <Link href="/features" className="inline-block px-4 py-2 rounded-lg bg-brand text-white text-xs font-bold">
            الانتقال إلى إدارة الميزات (تفعيل / تعطيل) ←
          </Link>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="الربط التلقائي مع أجهزة المعمل (ASTM E1394 / HL7 v2.5 Interface)">
      <div className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {(data?.analyzers ?? []).map((a) => (
            <div key={a.id} className="bg-surface border border-line rounded-xl p-3.5 shadow-sm space-y-1">
              <div className="flex justify-between items-center">
                <span className="font-mono font-bold text-brand">{a.protocol}</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">جاهز للربط</span>
              </div>
              <div className="font-extrabold text-sm">{a.name}</div>
              <div className="text-muted">{a.department} • {a.port}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleIngest} className="lg:col-span-7 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3 text-xs">
            <h2 className="font-bold text-sm">بوابة استقبال النتائج الآلية (Live HL7 / ASTM Ingestion Console)</h2>
            {resultMsg && (
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 text-emerald-700 dark:text-emerald-300 font-bold">
                {resultMsg}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <select
                value={protocol}
                onChange={(e) => {
                  const p = e.target.value as 'HL7' | 'ASTM';
                  setProtocol(p);
                  if (p === 'ASTM') {
                    setRawPayload('H|\\^&|||SYSMEX_XN550\nR|1|^^^HB|13.8|g/dL\nR|2|^^^WBC|6.9|10^3/uL\nR|3|^^^PLT|245|10^3/uL\nL|1|N');
                  } else {
                    setRawPayload('MSH|^~\\&|COBAS_C311|LAB|LIMS_PRO|EDGE|202612261100||ORU^R01|MSG01|P|2.5\nOBX|1|NM|CHOL||198|mg/dL\nOBX|2|NM|TG||142|mg/dL\nOBX|3|NM|HDL||52|mg/dL\nOBX|4|NM|HBA1C||6.1|%');
                  }
                }}
                className="px-2.5 py-2 rounded-lg bg-elevated border border-line font-bold"
              >
                <option value="HL7">HL7 v2.5 (ORU^R01)</option>
                <option value="ASTM">ASTM E1394 (R| Frames)</option>
              </select>
              <select
                value={analyzerName}
                onChange={(e) => setAnalyzerName(e.target.value)}
                className="px-2.5 py-2 rounded-lg bg-elevated border border-line"
              >
                {(data?.analyzers ?? []).map((a) => (
                  <option key={a.id} value={a.name}>{a.name}</option>
                ))}
              </select>
              <select
                value={sampleBarcode}
                onChange={(e) => setSampleBarcode(e.target.value)}
                className="px-2.5 py-2 rounded-lg bg-elevated border border-line font-mono"
              >
                {(data?.recentSamples ?? []).map((s) => (
                  <option key={s.id} value={s.barcode}>
                    {s.barcode} — {s.visit?.patient?.fullNameAr} ({s.orders?.map((o: any) => o.test.code).join(',')})
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={6}
              dir="ltr"
              value={rawPayload}
              onChange={(e) => setRawPayload(e.target.value)}
              className="w-full p-3 rounded-lg bg-elevated border border-line font-mono text-[11px]"
            />
            <button type="submit" className="px-4 py-2 rounded-lg bg-brand text-white font-bold">
              استقبال وحفظ النتائج تلقائياً من الجهاز ⚡
            </button>
          </form>

          <div className="lg:col-span-5 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3 text-xs">
            <h2 className="font-bold text-sm">سجل الاستقبال الآلي من الأجهزة ({data?.ingestionLogs?.length ?? 0})</h2>
            <div className="divide-y divide-line max-h-80 overflow-y-auto">
              {(data?.ingestionLogs ?? []).map((l) => (
                <div key={l.id} className="py-2 space-y-0.5">
                  <div className="flex justify-between font-bold">
                    <span className="text-brand">{l.actorName}</span>
                    <span className="text-muted font-mono">{new Date(l.createdAt).toLocaleTimeString('ar-EG')}</span>
                  </div>
                  <div className="text-muted font-mono text-[11px]">
                    Barcode: {(l.afterData as any)?.barcode} • Saved: {((l.afterData as any)?.saved ?? []).length} params
                  </div>
                </div>
              ))}
              {(data?.ingestionLogs ?? []).length === 0 && (
                <div className="py-8 text-center text-muted">لم يتم استقبال إرسال من الأجهزة بعد</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
