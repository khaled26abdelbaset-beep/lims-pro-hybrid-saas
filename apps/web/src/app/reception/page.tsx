'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { ReceptionModule } from '@/components/ReceptionModule';
import { apiRequest } from '@/lib/api';

export default function ReceptionPage() {
  const [contracts, setContracts] = useState<any[]>([]);
  const [doctors, setDoctors] = useState<any[]>([]);

  useEffect(() => {
    apiRequest('/api/v1/contracts').then(setContracts).catch(() => {});
    apiRequest('/api/v1/doctors').then(setDoctors).catch(() => {});
  }, []);

  return (
    <AppShell title="الاستقبال السريع وحجز الزيارات (Keyboard-First — F9)">
      <div className="space-y-4">
        <div className="bg-surface border border-line rounded-xl p-3 flex flex-wrap gap-3 text-xs items-center justify-between">
          <div className="font-semibold text-muted">
            جهات التعاقد النشطة: <strong className="text-brand">{contracts.length} جهة</strong> ({contracts.slice(0, 3).map((c) => c.nameAr).join(' • ')})
          </div>
          <div className="font-semibold text-muted">
            الأطباء المحوّلون المسجّلون: <strong className="text-brand">{doctors.length} طبيب</strong>
          </div>
        </div>
        <ReceptionModule onRefreshDashboard={() => {}} />
      </div>
    </AppShell>
  );
}
