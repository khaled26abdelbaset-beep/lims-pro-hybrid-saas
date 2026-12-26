'use client';

import React from 'react';
import { AppShell } from '@/components/AppShell';
import { RepricingModule } from '@/components/RepricingModule';
import { useLims } from '@/context/LimsContext';

export default function PricingPage() {
  const { liveVersion } = useLims();
  return (
    <AppShell title="استوديو إعادة التسعير الفردي والجماعي (متزامن مع الموبايل والفروع)">
      <RepricingModule key={liveVersion} />
    </AppShell>
  );
}
