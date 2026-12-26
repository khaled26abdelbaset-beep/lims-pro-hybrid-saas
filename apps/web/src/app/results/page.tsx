'use client';

import React from 'react';
import { AppShell } from '@/components/AppShell';
import { SamplesAndResultsModule } from '@/components/SamplesAndResultsModule';

export default function ResultsPage() {
  return (
    <AppShell title="قوائم العمل وإدخال النتائج والاعتماد الطبي (7 أنواع + Delta Check + BOM)">
      <SamplesAndResultsModule mode="results" />
    </AppShell>
  );
}
