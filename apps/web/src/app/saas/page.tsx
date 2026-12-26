'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { useLims } from '@/context/LimsContext';
import { apiRequest } from '@/lib/api';

export default function SaasPage() {
  const { liveVersion } = useLims();
  const [tenants, setTenants] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [syncStatus, setSyncStatus] = useState<any>(null);
  const [newLab, setNewLab] = useState({ slug: '', nameAr: '', nameEn: '', subdomain: '', planCode: 'PRO' as const });
  const [msg, setMsg] = useState('');

  async function load() {
    const [t, a, s] = await Promise.all([
      apiRequest('/api/v1/tenants').catch(() => []),
      apiRequest('/api/v1/audit').catch(() => []),
      apiRequest('/api/v1/sync/status').catch(() => null),
    ]);
    setTenants(t);
    setAuditLogs(a);
    setSyncStatus(s);
  }

  useEffect(() => {
    load();
  }, [liveVersion]);

  async function provisionLab(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiRequest('/api/v1/tenants', { method: 'POST', body: newLab });
    setMsg(`✓ تم إنشاء المعمل (${res.tenant.nameAr}) + ترخيص Ed25519 + تحميل ${res.seedStats.testsCount} تحليل قياسي في 16 قسماً!`);
    setNewLab({ slug: '', nameAr: '', nameEn: '', subdomain: '', planCode: 'PRO' });
    load();
  }

  return (
    <AppShell title="إدارة منصة الـ SaaS (Super Admin)، المزامنة الهجينة، وسجل التدقيق">
      <div className="space-y-5">
        {msg && <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 text-emerald-700 dark:text-emerald-300 text-xs font-bold">{msg}</div>}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
            <h2 className="font-bold text-sm">المعامل المشتركة وحالة التراخيص الأوفلاين ({tenants.length})</h2>
            {tenants.map((t) => (
              <div key={t.id} className="p-3 rounded-lg bg-elevated border border-line text-xs space-y-1">
                <div className="flex justify-between font-bold">
                  <span>{t.nameAr}</span>
                  <span className="text-brand">{t.planCode} • {t.licenseMode} ({t.daysRemaining} يوم)</span>
                </div>
                <div className="text-muted">نطاق: <code>{t.subdomain}.lims.app</code> • تحاليل: {t.counts?.tests} • زيارات: {t.counts?.visits} • فروع: {t.branches?.length}</div>
              </div>
            ))}
          </div>

          <form onSubmit={provisionLab} className="lg:col-span-5 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-2.5 text-xs">
            <h3 className="font-bold text-sm">+ تفعيل معمل جديد (One-Click SaaS Provisioning)</h3>
            <input required placeholder="الاسم بالعربي *" value={newLab.nameAr} onChange={(e) => setNewLab({ ...newLab, nameAr: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-elevated border border-line" />
            <input required placeholder="Name in English *" value={newLab.nameEn} onChange={(e) => setNewLab({ ...newLab, nameEn: e.target.value })} className="w-full px-3 py-2 rounded-lg bg-elevated border border-line" />
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="slug (e.g. shifa-lab)" value={newLab.slug} onChange={(e) => setNewLab({ ...newLab, slug: e.target.value, subdomain: e.target.value })} className="px-3 py-2 rounded-lg bg-elevated border border-line font-mono" />
              <select value={newLab.planCode} onChange={(e) => setNewLab({ ...newLab, planCode: e.target.value as any })} className="px-3 py-2 rounded-lg bg-elevated border border-line">
                <option value="STARTER">STARTER</option>
                <option value="PRO">PRO</option>
                <option value="ENTERPRISE">ENTERPRISE</option>
              </select>
            </div>
            <button type="submit" className="w-full py-2 rounded-lg bg-brand text-white font-bold">إنشاء المعمل + تحميل الكتالوج الـ 16 قسماً</button>
          </form>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-2 text-xs">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">محرك المزامنة الهجينة (Outbox ↔ Cloud)</h3>
              <button onClick={() => apiRequest('/api/v1/sync/flush', { method: 'POST' }).then(load)} className="px-3 py-1 rounded-lg bg-brand text-white font-bold">مزامنة فورية</button>
            </div>
            <div>معلق: <strong>{syncStatus?.pendingCount ?? 0}</strong> • تمت مزامنته: <strong>{syncStatus?.syncedCount ?? 0}</strong> • Node: <code>{syncStatus?.edgeNodeId}</code></div>
          </div>

          <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-2">
            <h3 className="font-bold text-sm">سجل التدقيق غير القابل للتعديل (Immutable Audit Trail)</h3>
            <div className="max-h-64 overflow-y-auto divide-y divide-line text-xs">
              {auditLogs.slice(0, 20).map((log) => (
                <div key={log.id} className="py-2 flex justify-between gap-2">
                  <div>
                    <span className="font-bold text-brand">{log.action}</span> <span className="text-muted">({log.channel})</span>
                    <div className="text-[11px] text-muted">{log.actorName}</div>
                  </div>
                  <span className="text-[11px] text-muted tabular-nums">{new Date(log.createdAt).toLocaleTimeString('ar-EG')}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
