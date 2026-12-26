'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { SamplesAndResultsModule } from '@/components/SamplesAndResultsModule';
import { apiRequest } from '@/lib/api';

export default function SamplesPage() {
  const [manifests, setManifests] = useState<any[]>([]);

  async function loadManifests() {
    setManifests(await apiRequest('/api/v1/quality/manifests'));
  }

  useEffect(() => {
    loadManifests().catch(() => {});
  }, []);

  return (
    <AppShell title="إدارة العينات والباركود وحوافظ نقل الفروع">
      <div className="space-y-5">
        <SamplesAndResultsModule mode="samples" />

        <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="font-bold text-sm">حوافظ نقل العينات بين الفروع والمعمل المركزي (Branch Dispatch Manifests)</h2>
            <button
              type="button"
              onClick={() =>
                apiRequest('/api/v1/quality/manifests', {
                  method: 'POST',
                  body: {
                    fromBranchName: 'فرع مدينة نصر — عباس العقاد',
                    toBranchName: 'الفرع الرئيسي — المعادي (المعمل المركزي)',
                    courierName: 'أ. علاء محمود',
                    sampleBarcodes: ['SMP-NEW-001', 'SMP-NEW-002'],
                  },
                }).then(loadManifests)
              }
              className="px-3 py-1.5 rounded-lg bg-brand text-white text-xs font-bold"
            >
              + إنشاء حافظة نقل جديدة
            </button>
          </div>
          <div className="divide-y divide-line text-xs">
            {manifests.map((m) => (
              <div key={m.id} className="py-2.5 flex flex-wrap justify-between items-center gap-2">
                <div>
                  <span className="font-mono font-bold text-brand">{m.manifestCode}</span> — {m.fromBranchName} ← <strong>{m.toBranchName}</strong>
                  <div className="text-muted">المندوب: {m.courierName ?? '—'} • العينات: {Array.isArray(m.sampleBarcodes) ? m.sampleBarcodes.join(', ') : ''}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-elevated border border-line font-bold">{m.status}</span>
                  {m.status === 'IN_TRANSIT' && (
                    <button onClick={() => apiRequest(`/api/v1/quality/manifests/${m.id}/receive`, { method: 'POST' }).then(loadManifests)} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold">
                      تأكيد استلام الحافظة ✓
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
