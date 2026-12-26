'use client';

import React, { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { SvgIcon } from './SvgIcons';

export function RepricingModule() {
  const [departments, setDepartments] = useState<any[]>([]);
  const [tests, setTests] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<'ALL' | 'DEPARTMENT'>('DEPARTMENT');
  const [departmentId, setDepartmentId] = useState('');
  const [mode, setMode] = useState<'PERCENTAGE' | 'FIXED_AMOUNT'>('PERCENTAGE');
  const [value, setValue] = useState(10);
  const [roundingStep, setRoundingStep] = useState<1 | 5 | 10>(5);
  const [reason, setReason] = useState('تحديث دوري لأسعار المحاليل');
  const [preview, setPreview] = useState<any[] | null>(null);
  const [lastBatchId, setLastBatchId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState('');

  async function loadData() {
    const [d, t, h] = await Promise.all([
      apiRequest('/api/v1/catalog/departments'),
      apiRequest(`/api/v1/catalog/search?q=${encodeURIComponent(q)}&includeInactive=true`),
      apiRequest('/api/v1/pricing/history'),
    ]);
    setDepartments(d);
    if (!departmentId && d[0]) setDepartmentId(d[0].id);
    setTests(t.items ?? []);
    setHistory(h ?? []);
  }

  useEffect(() => {
    loadData().catch(() => {});
  }, [q]);

  async function handleSinglePriceSave(testId: string, newPrice: number) {
    await apiRequest(`/api/v1/pricing/tests/${testId}`, {
      method: 'PATCH',
      body: { newPrice, reason: 'تعديل فردي من لوحة التحكم', channel: 'WEB_CONTROL_PANEL' },
    });
    setStatusMsg('✓ تم تحديث السعر ومزامنته مع الفروع المحلية فوراً');
    loadData();
  }

  async function handleBulk(dryRun: boolean) {
    const res = await apiRequest('/api/v1/pricing/bulk', {
      method: 'POST',
      body: {
        scope,
        departmentId: scope === 'DEPARTMENT' ? departmentId : undefined,
        mode,
        value: Number(value),
        roundingStep,
        reason,
        dryRun,
        channel: 'WEB_CONTROL_PANEL',
      },
    });
    if (dryRun) {
      setPreview(res.preview);
      setStatusMsg(`معاينة قبل التطبيق: سيتأثر ${res.affectedCount} تحليل (لم يُحفظ بعد)`);
    } else {
      setPreview(null);
      setLastBatchId(res.batchId);
      setStatusMsg(`✓ تم تطبيق إعادة التسعير الجماعي على ${res.affectedCount} تحليل بنجاح!`);
      loadData();
    }
  }

  async function handleRollback(batchId: string) {
    const res = await apiRequest(`/api/v1/pricing/rollback/${batchId}`, {
      method: 'POST',
      body: { channel: 'WEB_CONTROL_PANEL' },
    });
    setStatusMsg(`↺ تم التراجع بنجاح واستعادة أسعار ${res.restoredTestsCount} تحليل!`);
    setLastBatchId(null);
    loadData();
  }

  return (
    <div className="space-y-5">
      {statusMsg && (
        <div className="p-3 rounded-xl bg-brand-soft/60 border border-brand/30 text-brand text-sm font-semibold flex justify-between items-center">
          <span>{statusMsg}</span>
          {lastBatchId && (
            <button
              type="button"
              onClick={() => handleRollback(lastBatchId)}
              className="px-3 py-1 rounded-lg bg-amber-600 text-white text-xs font-bold flex items-center gap-1"
            >
              <SvgIcon name="undo" size={14} /> تراجع فوري عن الدفعة
            </button>
          )}
        </div>
      )}

      {/* Bulk Re-Pricing Wizard */}
      <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
        <h2 className="font-bold text-base flex items-center gap-2">
          <SvgIcon name="pricing" className="text-brand" />
          استوديو إعادة التسعير الذكي (فردي + جماعي مع معاينة وتراجع فوري)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-6 gap-2.5 text-xs">
          <select value={scope} onChange={(e) => setScope(e.target.value as any)} className="px-2.5 py-2 rounded-lg bg-elevated border border-line">
            <option value="DEPARTMENT">قسم طبي محدد</option>
            <option value="ALL">جميع التحاليل بالمعمل</option>
          </select>
          {scope === 'DEPARTMENT' && (
            <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="px-2.5 py-2 rounded-lg bg-elevated border border-line">
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.nameAr}</option>
              ))}
            </select>
          )}
          <select value={mode} onChange={(e) => setMode(e.target.value as any)} className="px-2.5 py-2 rounded-lg bg-elevated border border-line">
            <option value="PERCENTAGE">نسبة مئوية (%)</option>
            <option value="FIXED_AMOUNT">مبلغ ثابت (ج.م)</option>
          </select>
          <input
            type="number"
            value={value}
            onChange={(e) => setValue(Number(e.target.value))}
            className="px-2.5 py-2 rounded-lg bg-elevated border border-line tabular-nums"
            placeholder="القيمة"
          />
          <select value={roundingStep} onChange={(e) => setRoundingStep(Number(e.target.value) as any)} className="px-2.5 py-2 rounded-lg bg-elevated border border-line">
            <option value={5}>تقريب لأقرب 5 ج.م</option>
            <option value={10}>تقريب لأقرب 10 ج.م</option>
            <option value={1}>بدون تقريب (1 ج.م)</option>
          </select>
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="سبب التعديل"
            className="px-2.5 py-2 rounded-lg bg-elevated border border-line"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => handleBulk(true)}
            className="px-4 py-2 rounded-lg bg-elevated border border-line hover:border-brand text-xs font-bold"
          >
            1. معاينة الأسعار قبل التطبيق (Dry-Run)
          </button>
          <button
            type="button"
            onClick={() => handleBulk(false)}
            className="px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-bold"
          >
            2. اعتماد وتطبيق الأسعار الجديدة فوراً
          </button>
        </div>

        {preview && (
          <div className="mt-3 max-h-56 overflow-y-auto border border-line rounded-lg">
            <table className="w-full text-xs text-right">
              <thead className="bg-elevated border-b border-line">
                <tr>
                  <th className="p-2">الكود</th>
                  <th className="p-2">التحليل</th>
                  <th className="p-2">السعر الحالي</th>
                  <th className="p-2">السعر الجديد</th>
                  <th className="p-2">الفرق</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line tabular-nums">
                {preview.map((row) => (
                  <tr key={row.testId}>
                    <td className="p-2 font-mono">{row.code}</td>
                    <td className="p-2 font-semibold">{row.nameAr}</td>
                    <td className="p-2 text-muted">{row.oldPrice} ج.م</td>
                    <td className="p-2 font-bold text-brand">{row.newPrice} ج.م</td>
                    <td className="p-2 text-emerald-600">{row.diff >= 0 ? `+${row.diff}` : row.diff}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inline Single Test Price Editor */}
      <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <h3 className="font-bold text-sm">التعديل الفردي السريع لأسعار التحاليل</h3>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ابحث بالتحليل أو الاختصار لتعديل سعره..."
            className="w-72 px-3 py-1.5 text-xs rounded-lg bg-elevated border border-line"
          />
        </div>
        <div className="max-h-80 overflow-y-auto divide-y divide-line">
          {tests.slice(0, 35).map((t) => (
            <InlinePriceRow key={t.id} test={t} onSave={handleSinglePriceSave} />
          ))}
        </div>
      </div>

      {/* Price Change Audit History */}
      {history.length > 0 && (
        <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-2">
          <h3 className="font-bold text-sm">سجل تغييرات الأسعار الأخير (Price History)</h3>
          <div className="max-h-48 overflow-y-auto divide-y divide-line text-xs">
            {history.slice(0, 15).map((h) => (
              <div key={h.id} className="py-2 flex flex-wrap justify-between items-center gap-2">
                <div>
                  <span className="font-bold">{h.test?.nameAr}</span>{' '}
                  <span className="font-mono text-muted">({h.test?.code})</span>
                  <span className="mx-2 text-muted">{h.oldPrice} ← <strong className="text-brand">{h.newPrice} ج.م</strong></span>
                  <span className="px-1.5 py-0.5 rounded bg-elevated border border-line text-[11px]">{h.channel}</span>
                </div>
                <div className="flex items-center gap-2">
                  {h.batchId && !h.rolledBack && (
                    <button
                      type="button"
                      onClick={() => handleRollback(h.batchId)}
                      className="text-amber-600 font-bold hover:underline"
                    >
                      تراجع ↺
                    </button>
                  )}
                  {h.rolledBack && <span className="text-muted">(تم التراجع)</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function InlinePriceRow({ test, onSave }: { test: any; onSave: (id: string, price: number) => void }) {
  const [val, setVal] = useState<number>(test.basePrice);
  useEffect(() => setVal(test.basePrice), [test.basePrice]);
  return (
    <div className="py-2 flex items-center justify-between gap-3 text-xs">
      <div className="min-w-0">
        <span className="font-mono font-bold mr-1.5 px-1.5 py-0.5 rounded bg-elevated border border-line">{test.code}</span>
        <span className="font-semibold mx-1.5">{test.nameAr}</span>
        <span className="text-muted">({test.department?.nameAr})</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <input
          type="number"
          value={val}
          onChange={(e) => setVal(Number(e.target.value))}
          className="w-24 px-2 py-1 rounded bg-elevated border border-line tabular-nums font-bold"
        />
        <button
          type="button"
          disabled={val === test.basePrice}
          onClick={() => onSave(test.id, val)}
          className="px-3 py-1 rounded bg-brand disabled:opacity-40 text-white font-semibold"
        >
          حفظ
        </button>
      </div>
    </div>
  );
}
