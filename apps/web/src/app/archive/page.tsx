'use client';

import React from 'react';
import { AppShell } from '@/components/AppShell';
import { ArchiveModule } from '@/components/ArchiveModule';

export default function ArchivePage() {
  return (
    <AppShell title="الأرشيف الرقمي للتحاليل والبحث الذكي بالأولوية">
      <ArchiveModule />
    </AppShell>
  );
}
