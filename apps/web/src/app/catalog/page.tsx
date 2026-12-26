'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { SpecimenTubeSvg } from '@/components/SvgIcons';
import { useLims } from '@/context/LimsContext';
import { apiRequest } from '@/lib/api';

export default function CatalogPage() {
  const { liveVersion } = useLims();
  const [departments, setDepartments] = useState<any[]>([]);
  const [selectedDept, setSelectedDept] = useState('');
  const [q, setQ] = useState('');
  const [tests, setTests] = useState<any[]>([]);
  const [aliasDrafts, setAliasDrafts] = useState<Record<string, string>>({});

  async function load() {
    const [d, t] = await Promise.all([
      apiRequest('/api/v1/catalog/departments'),
      apiRequest(`/api/v1/catalog/search?q=${encodeURIComponent(q)}&departmentId=${selectedDept}&includeInactive=true`),
    ]);
    setDepartments(d);
    setTests(t.items ?? []);
  }

  useEffect(() => {
    load().catch(() => {});
  }, [q, selectedDept, liveVersion]);

  async function toggleActive(id: string, isActive: boolean) {
    await apiRequest(`/api/v1/catalog/tests/${id}`, { method: 'PATCH', body: { isActive } });
    load();
  }

  async function addCustomAlias(testId: string) {
    const txt = (aliasDrafts[testId] ?? '').trim();
    if (!txt) return;
    await apiRequest(`/api/v1/catalog/tests/${testId}/aliases`, { method: 'POST', body: { aliasText: txt, aliasType: 'AR_COLLOQUIAL' } });
    setAliasDrafts({ ...aliasDrafts, [testId]: '' });
    load();
  }

  return (
    <AppShell title="قاعدة التحاليل الطبية الشاملة (16 قسماً) وقاعدة الاختصارات">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => setSelectedDept('')} className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${!selectedDept ? 'bg-brand text-white border-brand' : 'bg-surface border-line'}`}>
            جميع الأقسام ({departments.length})
          </button>
          {departments.map((d) => (
            <button key={d.id} onClick={() => setSelectedDept(d.id)} className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${selectedDept === d.id ? 'bg-brand text-white border-brand' : 'bg-surface border-line'}`}>
              {d.nameAr} ({d._count?.tests ?? 0})
            </button>
          ))}
        </div>

        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث بالاسم العربي أو الإنجليزي أو الاختصار لإدارة التحاليل وإضافة اختصارات جديدة..."
          className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-line text-sm"
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {tests.map((t) => (
            <div key={t.id} className="bg-surface border border-line rounded-xl p-3.5 shadow-sm space-y-2 text-xs">
              <div className="flex justify-between items-start gap-2">
                <div className="flex items-center gap-2">
                  <SpecimenTubeSvg tubeColor={t.tubeColor} size={22} />
                  <div>
                    <div className="font-bold text-sm">{t.nameAr} <span className="font-mono text-xs text-brand">({t.code})</span></div>
                    <div className="text-muted">{t.nameEn} • {t.testType} • {t.basePrice} ج.م</div>
                  </div>
                </div>
                <button
                  onClick={() => toggleActive(t.id, !t.isActive)}
                  className={`px-2.5 py-1 rounded-lg font-bold ${t.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}
                >
                  {t.isActive ? 'نشط ✓' : 'موقوف'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {t.aliases?.map((a: any) => (
                  <span key={a.id} className="px-2 py-0.5 rounded bg-elevated border border-line text-[11px]">{a.aliasText}</span>
                ))}
              </div>
              <div className="flex gap-1.5 pt-1">
                <input
                  value={aliasDrafts[t.id] ?? ''}
                  onChange={(e) => setAliasDrafts({ ...aliasDrafts, [t.id]: e.target.value })}
                  placeholder="أضف اختصاراً أو اسماً دارجاً جديداً..."
                  className="flex-1 px-2.5 py-1 rounded-lg bg-elevated border border-line text-xs"
                />
                <button onClick={() => addCustomAlias(t.id)} className="px-3 py-1 rounded-lg bg-brand text-white font-bold">+ اختصار</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
