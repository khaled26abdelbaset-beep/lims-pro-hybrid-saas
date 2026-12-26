'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { useLims } from '@/context/LimsContext';
import { apiRequest, API_BASE_URL } from '@/lib/api';

function MiniTrendChart({ points }: { points: Array<{ date: string; value: number; flag: string }> }) {
  if (points.length === 0) return null;
  const vals = points.map((p) => p.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? 110 : 18 + (idx / (points.length - 1)) * 184;
    const y = 52 - ((p.value - min) / span) * 36;
    return { ...p, x, y };
  });
  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  return (
    <svg viewBox="0 0 220 66" className="w-full h-16">
      <polyline fill="none" stroke="#0F766E" strokeWidth="2.2" points={polyline} />
      {coords.map((c, i) => (
        <g key={i}>
          <circle cx={c.x} cy={c.y} r="4" fill={c.flag !== 'NORMAL' ? '#EA580C' : '#0F766E'} stroke="#FFF" strokeWidth="1.5" />
          <text x={c.x} y={c.y - 7} textAnchor="middle" fontSize="8.5" fontWeight="700" fill="currentColor">
            {c.value}
          </text>
        </g>
      ))}
    </svg>
  );
}

export default function DoctorPortalPage() {
  const { features, liveVersion } = useLims();
  const [data, setData] = useState<{ doctors: any[]; recentVisits: any[] } | null>(null);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('ALL');
  const [trends, setTrends] = useState<any>(null);

  useEffect(() => {
    if (!features.doctorPortal) return;
    apiRequest('/api/v1/addons/doctor-portal/overview').then(setData).catch(() => {});
  }, [features.doctorPortal, liveVersion]);

  async function loadPatientTrends(patientId: string) {
    const res = await apiRequest(`/api/v1/addons/doctor-portal/patients/${patientId}/trends`);
    setTrends(res);
  }

  if (!features.doctorPortal) {
    return (
      <AppShell title="بوابة الطبيب المحوّل">
        <div className="bg-surface border border-line rounded-xl p-8 text-center space-y-3 max-w-lg mx-auto mt-10">
          <h2 className="font-extrabold text-base">ميزة "بوابة الطبيب المحوّل" غير مفعّلة حالياً</h2>
          <p className="text-xs text-muted">يمكنك تفعيلها في أي وقت بضغطة واحدة من لوحة التحكم بالميزات.</p>
          <Link href="/features" className="inline-block px-4 py-2 rounded-lg bg-brand text-white text-xs font-bold">
            الانتقال إلى إدارة الميزات (تفعيل / تعطيل) ←
          </Link>
        </div>
      </AppShell>
    );
  }

  const filteredVisits = (data?.recentVisits ?? []).filter(
    (v) => selectedDoctorId === 'ALL' || v.referringDoctorId === selectedDoctorId,
  );

  return (
    <AppShell title="بوابة الطبيب المحوّل ومنحنيات تطور الحالات (Doctor Referral Portal)">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-sm">الأطباء المحوّلون وأكواد البوابة</h2>
          <button
            type="button"
            onClick={() => setSelectedDoctorId('ALL')}
            className={`w-full text-right px-3 py-2 rounded-lg text-xs font-bold border ${
              selectedDoctorId === 'ALL' ? 'border-brand bg-brand-soft/40 text-brand' : 'border-line bg-elevated'
            }`}
          >
            جميع الأطباء والزيارات ({data?.recentVisits?.length ?? 0})
          </button>
          <div className="space-y-2 max-h-[460px] overflow-y-auto">
            {(data?.doctors ?? []).map((d) => (
              <div
                key={d.id}
                onClick={() => setSelectedDoctorId(d.id)}
                className={`p-3 rounded-lg border cursor-pointer text-xs space-y-1 transition ${
                  selectedDoctorId === d.id ? 'border-brand bg-brand-soft/40' : 'border-line bg-elevated hover:border-brand/50'
                }`}
              >
                <div className="flex justify-between font-bold">
                  <span>{d.nameAr}</span>
                  <span className="font-mono text-brand">{d.portalCode}</span>
                </div>
                <div className="text-muted">{d.specialtyAr ?? 'طبيب معالج'}</div>
                <div className="flex gap-3 text-[11px] pt-1">
                  <span>المرضى: <strong>{d.uniquePatientsCount}</strong></span>
                  <span>الزيارات: <strong>{d.visitsCount}</strong></span>
                  {d.abnormalResultsCount > 0 && (
                    <span className="text-orange-600 font-bold">تنبيهات شاذة: {d.abnormalResultsCount}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 space-y-4">
          <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
            <h2 className="font-bold text-sm">نتائج المرضى المحوّلين ({filteredVisits.length})</h2>
            <div className="divide-y divide-line text-xs max-h-72 overflow-y-auto">
              {filteredVisits.map((v) => (
                <div key={v.id} className="py-2.5 flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <div className="font-bold">{v.patient?.fullNameAr}</div>
                    <div className="text-muted">
                      {v.visitNumber} • {v.referringDoctor?.nameAr ?? 'مراجع مباشر'} •{' '}
                      {v.orders?.map((o: any) => o.test.code).join('، ')}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => loadPatientTrends(v.patient.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-brand text-white font-bold"
                    >
                      عرض منحنى التطور 📈
                    </button>
                    <a
                      href={`${API_BASE_URL}/api/v1/reports/visit/${v.id}/html`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-elevated border border-line font-semibold"
                    >
                      التقرير
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
            <h2 className="font-bold text-sm">منحنيات تطور المؤشرات الحيوية عبر الزيارات (Biomarker Trends)</h2>
            {!trends ? (
              <p className="text-xs text-muted py-6 text-center">
                اضغط "عرض منحنى التطور" لأي مريض لمقارنة تطور السكر التراكمي والدهون والغدة والكلى زمنياً
              </p>
            ) : (
              <div className="space-y-3">
                <div className="text-xs font-bold text-brand">
                  المريض: {trends.patient.fullNameAr} ({trends.patient.age?.labelAr}) — {trends.series.length} مؤشر مسجل
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {trends.series.map((s: any) => (
                    <div key={s.code} className="p-3 rounded-lg bg-elevated border border-line space-y-1">
                      <div className="flex justify-between text-xs font-bold">
                        <span>{s.nameEn} ({s.code})</span>
                        <span className="text-muted">{s.unit ?? ''}</span>
                      </div>
                      <MiniTrendChart points={s.points} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
