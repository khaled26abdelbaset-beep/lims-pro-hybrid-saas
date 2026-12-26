'use client';

import React, { useEffect, useState } from 'react';
import { apiRequest, API_BASE_URL } from '@/lib/api';
import { SvgIcon, SpecimenTubeSvg } from './SvgIcons';

export function SamplesAndResultsModule({ mode }: { mode: 'samples' | 'results' }) {
  const [samples, setSamples] = useState<any[]>([]);
  const [worklist, setWorklist] = useState<any[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<any>(null);
  const [paramDrafts, setParamDrafts] = useState<Record<string, string>>({});
  const [richText, setRichText] = useState('');
  const [cultureOrganism, setCultureOrganism] = useState('Escherichia coli');
  const [feedback, setFeedback] = useState('');

  async function refresh() {
    if (mode === 'samples') {
      setSamples(await apiRequest('/api/v1/samples'));
    } else {
      setWorklist(await apiRequest('/api/v1/results/worklist'));
    }
  }

  useEffect(() => {
    refresh().catch(() => {});
  }, [mode]);

  function openOrder(order: any) {
    setSelectedOrder(order);
    const map: Record<string, string> = {};
    for (const rv of order.resultValues ?? []) {
      map[rv.parameterId] = rv.rawValue;
    }
    setParamDrafts(map);
    setRichText(order.richTextReport ?? '');
    setFeedback('');
  }

  async function saveResults() {
    if (!selectedOrder) return;
    const body: any = {};
    if (selectedOrder.test.testType === 'CULTURE') {
      body.cultureResult = {
        growthStatus: 'GROWTH',
        organism: cultureOrganism,
        colonyCount: '> 100,000 CFU/mL',
        antibiotics: [
          { name: 'Nitrofurantoin', interpretation: 'S', mic: '16' },
          { name: 'Ciprofloxacin', interpretation: 'S', mic: '0.25' },
          { name: 'Amoxicillin/Clavulanate', interpretation: 'R', mic: '32' },
        ],
      };
    } else if (selectedOrder.test.testType === 'TEXT_RICH') {
      body.richTextReport = richText || 'Microscopic examination shows benign reactive changes with no evidence of malignancy.';
    } else {
      body.values = Object.entries(paramDrafts)
        .filter(([, v]) => v !== '')
        .map(([parameterId, rawValue]) => ({ parameterId, rawValue }));
    }

    const res = await apiRequest(`/api/v1/results/orders/${selectedOrder.id}/save`, { method: 'POST', body });
    setFeedback(`✓ تم حفظ النتائج وحساب المعادلات تلقائياً (${res.savedValues?.length ?? 0} قيمة)`);
    await refresh();
  }

  async function verifyOrApprove(orderId: string, action: 'tech-verify' | 'medical-approve') {
    await apiRequest(`/api/v1/results/orders/${orderId}/${action}`, { method: 'POST', body: { channel: 'WEB' } });
    setFeedback(action === 'medical-approve' ? '✓ تم الاعتماد الطبي النهائي ونشر التقرير بـ QR على بوابة المريض!' : '✓ تمت المراجعة الفنية');
    await refresh();
  }

  if (mode === 'samples') {
    return (
      <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
        <h2 className="font-bold text-base flex items-center gap-2">
          <SvgIcon name="samples" className="text-brand" />
          إدارة العينات والباركود (سحب / استلام بالمعمل / رفض)
        </h2>
        <div className="divide-y divide-line">
          {samples.map((s) => (
            <div key={s.id} className="py-3 flex flex-wrap justify-between items-center gap-3 text-xs">
              <div className="flex items-center gap-3">
                <SpecimenTubeSvg tubeColor={s.tubeColor} size={24} />
                <div>
                  <div className="font-bold text-sm">
                    {s.visit?.patient?.fullNameAr}{' '}
                    <span className="font-mono text-xs text-brand">({s.barcode})</span>
                  </div>
                  <div className="text-muted">
                    التحاليل: {s.orders?.map((o: any) => o.test.code).join('، ')} • الحالة: <strong>{s.status}</strong>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {s.status === 'PENDING_COLLECTION' && (
                  <button
                    type="button"
                    onClick={() => apiRequest(`/api/v1/samples/${s.id}/collect`, { method: 'POST' }).then(refresh)}
                    className="px-3 py-1.5 rounded-lg bg-brand text-white font-semibold"
                  >
                    تأكيد السحب ✓
                  </button>
                )}
                {s.status === 'COLLECTED' && (
                  <button
                    type="button"
                    onClick={() => apiRequest(`/api/v1/samples/${s.id}/receive`, { method: 'POST' }).then(refresh)}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-semibold"
                  >
                    استلام بالمعمل
                  </button>
                )}
                {s.status !== 'COMPLETED' && s.status !== 'REJECTED' && (
                  <button
                    type="button"
                    onClick={() =>
                      apiRequest(`/api/v1/samples/${s.id}/reject`, {
                        method: 'POST',
                        body: { reason: 'HEMOLYZED', notes: 'عينة متحللة — يرجى إعادة السحب' },
                      }).then(refresh)
                    }
                    className="px-3 py-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200 font-semibold"
                  >
                    رفض العينة
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-5 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-2">
        <h2 className="font-bold text-sm flex items-center gap-2">
          <SvgIcon name="results" className="text-brand" />
          قائمة عمل النتائج والاعتماد الطبي ({worklist.length})
        </h2>
        <div className="max-h-[520px] overflow-y-auto divide-y divide-line">
          {worklist.map((o) => (
            <div
              key={o.id}
              onClick={() => openOrder(o)}
              className={`py-2.5 px-2.5 cursor-pointer rounded-lg transition text-xs ${
                selectedOrder?.id === o.id ? 'bg-brand-soft/50' : 'hover:bg-elevated'
              }`}
            >
              <div className="flex justify-between font-bold">
                <span>{o.visit?.patient?.fullNameAr}</span>
                <span className="text-brand">{o.test.code}</span>
              </div>
              <div className="flex justify-between text-muted mt-0.5">
                <span>{o.test.nameAr}</span>
                <span className="font-semibold">{o.workflowStatus}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="lg:col-span-7 bg-surface border border-line rounded-xl p-4 shadow-sm">
        {!selectedOrder ? (
          <div className="py-16 text-center text-sm text-muted">اختر تحليلاً من قائمة العمل لإدخال النتائج والمراجعة والاعتماد</div>
        ) : (
          <div className="space-y-4">
            <div className="flex justify-between items-start pb-3 border-b border-line">
              <div>
                <h3 className="font-bold text-base">
                  {selectedOrder.test.nameAr} — {selectedOrder.test.nameEn}
                </h3>
                <p className="text-xs text-muted">
                  المريض: {selectedOrder.visit.patient.fullNameAr} • زيارة: {selectedOrder.visit.visitNumber} • نوع: {selectedOrder.test.testType}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <a
                  href={`${API_BASE_URL}/api/v1/reports/visit/${selectedOrder.visitId}/html`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs px-2.5 py-1.5 rounded-lg border border-line bg-elevated font-semibold flex items-center gap-1"
                >
                  <SvgIcon name="printer" size={14} /> معاينة التقرير
                </a>
                <a
                  href={`${API_BASE_URL}/api/v1/reports/visit/${selectedOrder.visitId}/invoice-html`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs px-2.5 py-1.5 rounded-lg border border-line bg-elevated font-semibold"
                >
                  الفاتورة
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await apiRequest(`/api/v1/notifications/send-result/${selectedOrder.visitId}`, {
                      method: 'POST',
                      body: { channel: 'WHATSAPP' },
                    });
                    setFeedback('✓ تم تجهيز رسالة التقرير الطبي عبر واتساب وتسجيلها بسجل التسليم!');
                    if (res?.whatsappDeepLink) window.open(res.whatsappDeepLink, '_blank', 'noopener,noreferrer');
                  }}
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  إرسال واتساب ↗
                </button>
              </div>
            </div>

            {feedback && (
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                {feedback}
              </div>
            )}

            {selectedOrder.test.testType === 'CULTURE' ? (
              <div className="space-y-2 text-xs">
                <label className="block font-semibold">الكائن المعزول (Organism)</label>
                <input
                  value={cultureOrganism}
                  onChange={(e) => setCultureOrganism(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-elevated border border-line"
                />
                <p className="text-muted">سيتم توليد جدول المضادات الحيوية القياسي (CLSI S/I/R) مع النتيجة تلقائياً.</p>
              </div>
            ) : selectedOrder.test.testType === 'TEXT_RICH' ? (
              <textarea
                rows={6}
                value={richText}
                onChange={(e) => setRichText(e.target.value)}
                placeholder="اكتب التقرير الطبي السردي (Gross / Microscopic / Diagnosis)..."
                className="w-full p-3 rounded-lg bg-elevated border border-line text-sm"
              />
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {selectedOrder.test.parameters.map((p: any) => (
                  <div key={p.id} className="grid grid-cols-12 gap-2 items-center text-xs bg-elevated p-2 rounded-lg">
                    <div className="col-span-5">
                      <div className="font-bold">{p.nameEn}</div>
                      <div className="text-[11px] text-muted">{p.unit ?? ''} {p.inputType === 'FORMULA' ? '• محسوب تلقائياً ⚡' : ''}</div>
                    </div>
                    <div className="col-span-4">
                      {p.inputType === 'FORMULA' ? (
                        <div className="px-2.5 py-1.5 rounded bg-surface border border-dashed border-brand/50 font-mono font-bold text-brand tabular-nums">
                          {paramDrafts[p.id] ?? 'يُحسب عند الحفظ'}
                        </div>
                      ) : p.inputType === 'SELECT' && Array.isArray(p.selectOptions) ? (
                        <select
                          value={paramDrafts[p.id] ?? ''}
                          onChange={(e) => setParamDrafts({ ...paramDrafts, [p.id]: e.target.value })}
                          className="w-full px-2 py-1.5 rounded bg-surface border border-line"
                        >
                          <option value="">اختر...</option>
                          {p.selectOptions.map((opt: string) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          value={paramDrafts[p.id] ?? ''}
                          onChange={(e) => setParamDrafts({ ...paramDrafts, [p.id]: e.target.value })}
                          className="w-full px-2.5 py-1.5 rounded bg-surface border border-line font-mono tabular-nums"
                          placeholder="القيمة..."
                        />
                      )}
                    </div>
                    <div className="col-span-3 text-[11px] text-muted text-left">
                      {p.referenceRanges?.[0]?.displayText ??
                        (p.referenceRanges?.[0]?.lowNormal != null ? `${p.referenceRanges[0].lowNormal} – ${p.referenceRanges[0].highNormal}` : '—')}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-2 border-t border-line">
              <button
                type="button"
                onClick={saveResults}
                className="px-4 py-2 rounded-lg bg-brand text-white text-xs font-bold"
              >
                حفظ النتائج وحساب المعادلات
              </button>
              <button
                type="button"
                onClick={() => verifyOrApprove(selectedOrder.id, 'tech-verify')}
                className="px-4 py-2 rounded-lg bg-sky-600 text-white text-xs font-bold"
              >
                مراجعة فنية (Tech Verify)
              </button>
              <button
                type="button"
                onClick={() => verifyOrApprove(selectedOrder.id, 'medical-approve')}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center gap-1"
              >
                <SvgIcon name="check" size={14} /> اعتماد طبي نهائي ونشر QR
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
