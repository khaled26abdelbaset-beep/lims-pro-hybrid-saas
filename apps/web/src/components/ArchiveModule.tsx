'use client';

import React, { useEffect, useState } from 'react';
import { apiRequest, API_BASE_URL } from '@/lib/api';
import { SvgIcon } from './SvgIcons';

export function ArchiveModule() {
  const [q, setQ] = useState('');
  const [testQuery, setTestQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [onlyAbnormal, setOnlyAbnormal] = useState(false);
  const [results, setResults] = useState<any[]>([]);
  const [latencyMs, setLatencyMs] = useState(0);
  const [selectedTimeline, setSelectedTimeline] = useState<any>(null);

  async function runSearch() {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (testQuery) params.set('testQuery', testQuery);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (onlyAbnormal) params.set('onlyAbnormal', 'true');
    const res = await apiRequest(`/api/v1/archive/search?${params.toString()}`);
    setResults(res.items ?? []);
    setLatencyMs(res.latencyMs ?? 0);
  }

  useEffect(() => {
    const t = setTimeout(runSearch, 120);
    return () => clearTimeout(t);
  }, [q, testQuery, dateFrom, dateTo, onlyAbnormal]);

  async function openPatientTimeline(patientId: string) {
    const data = await apiRequest(`/api/v1/archive/patient/${patientId}/timeline`);
    setSelectedTimeline(data);
  }

  return (
    <div className="space-y-4">
      {/* Unified Flexible Archive Search Bar */}
      <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold flex items-center gap-2">
            <SvgIcon name="archive" className="text-brand" />
            الأرشيف الرقمي للتحاليل والبحث الذكي بالأولوية
          </h2>
          <span className="text-xs px-2.5 py-1 rounded-full bg-brand-soft text-brand font-semibold tabular-nums">
            زمن الاسترجاع: {latencyMs} ms • {results.length} نتيجة مرتبة بالأولوية
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="بحث باسم المريض (كامل أو جزئي)، رقم الهاتف، رقم الزيارة، أو الباركود..."
            className="md:col-span-4 px-3 py-2 rounded-lg bg-elevated border border-line text-sm focus:ring-2 focus:ring-brand outline-none"
          />
          <input
            value={testQuery}
            onChange={(e) => setTestQuery(e.target.value)}
            placeholder="فلترة بالتحليل أو الاختصار (مثلاً: HbA1c، صورة دم، TSH)..."
            className="md:col-span-3 px-3 py-2 rounded-lg bg-elevated border border-line text-sm focus:ring-2 focus:ring-brand outline-none"
          />
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="md:col-span-2 px-2.5 py-2 rounded-lg bg-elevated border border-line text-xs"
            title="من تاريخ"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="md:col-span-2 px-2.5 py-2 rounded-lg bg-elevated border border-line text-xs"
            title="إلى تاريخ"
          />
          <label className="md:col-span-1 flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer bg-elevated border border-line rounded-lg px-2">
            <input
              type="checkbox"
              checked={onlyAbnormal}
              onChange={(e) => setOnlyAbnormal(e.target.checked)}
              className="accent-brand"
            />
            شاذ فقط
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Priority-Ranked Results List */}
        <div className="lg:col-span-7 bg-surface border border-line rounded-xl overflow-hidden shadow-sm">
          <div className="divide-y divide-line">
            {results.map((entry) => {
              const item = entry.item;
              const tierStyle =
                entry.priorityTier === 1
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                  : entry.priorityTier === 2
                    ? 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
              return (
                <div
                  key={item.visitId}
                  onClick={() => openPatientTimeline(item.patientId)}
                  className="p-3.5 hover:bg-elevated cursor-pointer transition space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${tierStyle}`}>
                        {entry.priorityLabelAr}
                      </span>
                      <span className="font-bold text-sm">{item.patientNameAr}</span>
                      <span className="text-xs text-muted">({item.age?.labelAr})</span>
                    </div>
                    <span className="font-mono text-xs text-muted tabular-nums">
                      {new Date(item.createdAt).toLocaleDateString('ar-EG', {
                        weekday: 'short',
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <div className="flex flex-wrap gap-1.5">
                      <span className="font-mono bg-elevated px-1.5 py-0.5 rounded border border-line">{item.visitNumber}</span>
                      {item.testCodes.map((code: string, idx: number) => (
                        <span key={idx} className="px-2 py-0.5 rounded bg-brand-soft/60 text-brand font-semibold">
                          {code}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      {item.criticalCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold">
                          حرج ({item.criticalCount})
                        </span>
                      )}
                      {item.abnormalCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 font-bold">
                          غير طبيعي ({item.abnormalCount})
                        </span>
                      )}
                      <span className="text-brand font-semibold">عرض الملف الكامل ←</span>
                    </div>
                  </div>
                </div>
              );
            })}
            {results.length === 0 && (
              <div className="p-8 text-center text-sm text-muted">لا توجد نتائج مطابقة للفلاتر الحالية</div>
            )}
          </div>
        </div>

        {/* Full Chronological Patient Archive Drawer */}
        <div className="lg:col-span-5 bg-surface border border-line rounded-xl p-4 shadow-sm">
          {!selectedTimeline ? (
            <div className="py-16 text-center text-sm text-muted space-y-2">
              <SvgIcon name="archive" size={32} className="mx-auto text-muted" />
              <p>اضغط على أي مريض من قائمة الأولوية لعرض ملفه الزمني الكامل باليوم والتاريخ وكل التحاليل والنتائج</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="pb-3 border-b border-line flex justify-between items-start">
                <div>
                  <h3 className="font-bold text-base">{selectedTimeline.patient.fullNameAr}</h3>
                  <p className="text-xs text-muted">
                    {selectedTimeline.patient.mrn} • {selectedTimeline.patient.phone} • {selectedTimeline.patient.age?.labelAr}
                  </p>
                </div>
                <span className="text-xs px-2.5 py-1 rounded-full bg-brand-soft text-brand font-bold">
                  {selectedTimeline.patient.visits.length} زيارة مؤرشفة
                </span>
              </div>

              <div className="space-y-3 max-h-[480px] overflow-y-auto">
                {selectedTimeline.patient.visits.map((v: any) => (
                  <div key={v.id} className="p-3 rounded-lg bg-elevated border border-line space-y-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-mono font-bold text-brand">{v.visitNumber}</span>
                      <span className="text-muted tabular-nums">
                        {new Date(v.createdAt).toLocaleString('ar-EG')}
                      </span>
                    </div>
                    {v.orders.map((o: any) => (
                      <div key={o.id} className="bg-surface p-2.5 rounded border border-line space-y-1.5">
                        <div className="flex justify-between text-xs font-bold">
                          <span>{o.test.nameAr} ({o.test.code})</span>
                          <span className="text-emerald-600">{o.workflowStatus}</span>
                        </div>
                        {o.resultValues.map((rv: any) => (
                          <div key={rv.id} className="flex justify-between text-xs tabular-nums">
                            <span className="text-muted">{rv.parameter.nameEn}</span>
                            <span
                              className={`font-bold ${
                                rv.flag !== 'NORMAL' ? 'text-orange-600 dark:text-orange-400' : 'text-ink'
                              }`}
                            >
                              {rv.rawValue} {rv.unitSnapshot ?? ''} ({rv.flag})
                            </span>
                          </div>
                        ))}
                      </div>
                    ))}
                    <div className="flex flex-wrap justify-end gap-1.5 pt-1">
                      <a
                        href={`${API_BASE_URL}/api/v1/reports/visit/${v.id}/html?letterhead=true`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs px-2.5 py-1 rounded bg-brand text-white font-semibold flex items-center gap-1"
                      >
                        <SvgIcon name="printer" size={13} />
                        تقرير بالترويسة
                      </a>
                      <a
                        href={`${API_BASE_URL}/api/v1/reports/visit/${v.id}/html?letterhead=false`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs px-2.5 py-1 rounded border border-line bg-surface font-semibold"
                      >
                        بدون ترويسة
                      </a>
                      <a
                        href={`${API_BASE_URL}/api/v1/reports/visit/${v.id}/invoice-html`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs px-2.5 py-1 rounded border border-line bg-surface font-semibold"
                      >
                        الفاتورة
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await apiRequest(`/api/v1/notifications/send-result/${v.id}`, {
                            method: 'POST',
                            body: { channel: 'WHATSAPP' },
                          });
                          if (res?.whatsappDeepLink) window.open(res.whatsappDeepLink, '_blank', 'noopener,noreferrer');
                        }}
                        className="text-xs px-2.5 py-1 rounded bg-emerald-600 text-white font-bold"
                      >
                        إرسال واتساب ↗
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
