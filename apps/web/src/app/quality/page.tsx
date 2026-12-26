'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { useLims } from '@/context/LimsContext';
import { apiRequest } from '@/lib/api';

export default function QualityPage() {
  const { liveVersion } = useLims();
  const [materials, setMaterials] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [measured, setMeasured] = useState('100.5');

  async function load() {
    const [m, a] = await Promise.all([
      apiRequest('/api/v1/quality/iqc'),
      apiRequest('/api/v1/quality/critical-alerts'),
    ]);
    setMaterials(m);
    setAlerts(a);
  }

  useEffect(() => {
    load().catch(() => {});
  }, [liveVersion]);

  async function addRun(materialId: string) {
    await apiRequest(`/api/v1/quality/iqc/${materialId}/runs`, {
      method: 'POST',
      body: { measuredValue: Number(measured) },
    });
    load();
  }

  async function documentAlert(id: string) {
    await apiRequest(`/api/v1/quality/critical-alerts/${id}/document`, {
      method: 'POST',
      body: { notifiedPerson: 'الطبيب المعالج / المريض', notifyMethod: 'PHONE', readbackNotes: 'تم الإبلاغ والتأكيد اللفظي Read-Back وفق ISO 15189' },
    });
    load();
  }

  return (
    <AppShell title="مراقبة الجودة الداخلية IQC (Levey-Jennings / Westgard) وسجل القيم الحرجة">
      <div className="space-y-5">
        {materials.map((mat) => {
          const runs = mat.runs ?? [];
          const w = 520, h = 160;
          const mapY = (z: number) => Math.max(12, Math.min(h - 12, h / 2 - (z / 3.5) * (h / 2 - 14)));
          const pts = runs
            .map((r: any, i: number) => `${30 + (i * (w - 60)) / Math.max(1, runs.length - 1)},${mapY(r.zScore)}`)
            .join(' ');

          return (
            <div key={mat.id} className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div>
                  <h2 className="font-bold text-sm">{mat.parameterName} — {mat.analyzerName}</h2>
                  <p className="text-xs text-muted">Lot: {mat.lotNumber} • Mean: <strong>{mat.targetMean}</strong> • SD: <strong>{mat.targetSd} {mat.unit}</strong></p>
                </div>
                <div className="flex gap-2 text-xs">
                  <input value={measured} onChange={(e) => setMeasured(e.target.value)} className="w-24 px-2.5 py-1.5 rounded-lg bg-elevated border border-line tabular-nums font-mono" />
                  <button onClick={() => addRun(mat.id)} className="px-3 py-1.5 rounded-lg bg-brand text-white font-bold">+ تسجيل قراءة QC</button>
                </div>
              </div>

              {/* Pure SVG Levey-Jennings Control Chart */}
              <div className="overflow-x-auto bg-elevated p-3 rounded-xl border border-line">
                <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="mx-auto">
                  <line x1="25" y1={mapY(3)} x2={w - 15} y2={mapY(3)} stroke="#DC2626" strokeDasharray="4 4" strokeWidth="1" />
                  <line x1="25" y1={mapY(2)} x2={w - 15} y2={mapY(2)} stroke="#D97706" strokeDasharray="3 3" strokeWidth="1" />
                  <line x1="25" y1={mapY(0)} x2={w - 15} y2={mapY(0)} stroke="#0F766E" strokeWidth="1.4" />
                  <line x1="25" y1={mapY(-2)} x2={w - 15} y2={mapY(-2)} stroke="#D97706" strokeDasharray="3 3" strokeWidth="1" />
                  <line x1="25" y1={mapY(-3)} x2={w - 15} y2={mapY(-3)} stroke="#DC2626" strokeDasharray="4 4" strokeWidth="1" />
                  <text x="4" y={mapY(3) + 4} fontSize="9" fill="#DC2626">+3SD</text>
                  <text x="4" y={mapY(2) + 4} fontSize="9" fill="#D97706">+2SD</text>
                  <text x="4" y={mapY(0) + 4} fontSize="9" fill="#0F766E">Mean</text>
                  <text x="4" y={mapY(-2) + 4} fontSize="9" fill="#D97706">-2SD</text>
                  <text x="4" y={mapY(-3) + 4} fontSize="9" fill="#DC2626">-3SD</text>
                  {runs.length > 1 && <polyline fill="none" stroke="#0369A1" strokeWidth="2" points={pts} />}
                  {runs.map((r: any, i: number) => {
                    const cx = 30 + (i * (w - 60)) / Math.max(1, runs.length - 1);
                    const cy = mapY(r.zScore);
                    const color = r.westgardStatus.startsWith('REJECT') ? '#DC2626' : r.westgardStatus.startsWith('WARNING') ? '#D97706' : '#059669';
                    return <circle key={r.id} cx={cx} cy={cy} r="4.5" fill={color} />;
                  })}
                </svg>
              </div>
            </div>
          );
        })}

        {/* Critical / Panic Value Read-Back Log */}
        <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-sm text-red-600">سجل القيم الحرجة وتوثيق الإبلاغ الإلزامي (ISO 15189 Read-Back Log)</h2>
          {alerts.length === 0 ? (
            <p className="text-xs text-muted">لا توجد قيم حرجة مسجلة حالياً ✓</p>
          ) : (
            <div className="divide-y divide-line text-xs">
              {alerts.map((al) => (
                <div key={al.id} className="py-2.5 flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <span className="font-bold text-red-600">[{al.flag}] {al.parameterName} = {al.criticalValue}</span> — المريض: <strong>{al.patientNameAr}</strong>
                    <div className="text-muted">{al.readbackNotes ?? 'بانتظار توثيق الإبلاغ الفوري للطبيب/المريض'}</div>
                  </div>
                  {al.status === 'PENDING_READBACK' ? (
                    <button onClick={() => documentAlert(al.id)} className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-bold">
                      توثيق الإبلاغ الآن ✓
                    </button>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">تم التوثيق ✓</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
