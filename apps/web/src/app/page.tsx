'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { SvgIcon } from '@/components/SvgIcons';
import { useLims } from '@/context/LimsContext';
import { apiRequest } from '@/lib/api';

export default function DashboardPage() {
  const { liveVersion } = useLims();
  const [dash, setDash] = useState<any>(null);
  const [bi, setBi] = useState<any>(null);

  async function load() {
    const [d, b] = await Promise.all([
      apiRequest('/api/v1/billing/dashboard'),
      apiRequest('/api/v1/analytics/bi'),
    ]);
    setDash(d);
    setBi(b);
  }

  useEffect(() => {
    load().catch(() => {});
  }, [liveVersion]);

  const maxDeptRev = Math.max(1, ...(bi?.revenueByDepartment?.map((d: any) => d.revenue) ?? [1]));

  return (
    <AppShell title="لوحة القيادة التنفيذية وذكاء الأعمال (Executive BI)">
      <div className="space-y-5">
        {dash && bi && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard label="إجمالي الإيرادات" value={`${bi.summary.totalRevenue.toLocaleString()} ج.م`} sub={`هامش الربح بعد المحاليل: ${bi.summary.grossMarginEgp} ج.م`} icon="billing" />
              <StatCard label="الزيارات المؤرشفة" value={String(dash.kpis.totalVisitsCount)} sub={`اليوم: ${dash.kpis.todayVisitsCount} • التعاقدات: ${bi.summary.activeContracts}`} icon="reception" />
              <StatCard label="المخازن والجودة" value={`${bi.summary.lowStockCount} صنف منخفض`} sub={`نسبة رفض العينات: ${bi.summary.rejectionRatePct}%`} icon="alert" />
              <StatCard label="موافقات وقيم حرجة" value={`${dash.pendingApprovals.length} موافقة`} sub={`قيم حرجة معلقة: ${bi.summary.pendingCriticalReadbacks}`} icon="mobile" />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* BI Revenue by Department */}
              <div className="lg:col-span-7 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
                <div className="flex justify-between items-center">
                  <h2 className="font-bold text-sm">الإيراد وتكلفة المحاليل حسب القسم الطبي (BI)</h2>
                  <span className="text-xs text-muted">نقدي: {bi.summary.totalCashShare} ج.م • تعاقدات: {bi.summary.totalContractShare} ج.م</span>
                </div>
                <div className="space-y-2.5">
                  {bi.revenueByDepartment.slice(0, 8).map((dept: any) => (
                    <div key={dept.nameAr} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-bold">{dept.nameAr} ({dept.ordersCount} تحليل)</span>
                        <span className="tabular-nums font-bold text-brand">{dept.revenue} ج.م <span className="text-muted font-normal">(تكلفة كيتس: {dept.reagentCost} ج.م)</span></span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-elevated overflow-hidden">
                        <div className="h-full bg-brand rounded-full" style={{ width: `${Math.round((dept.revenue / maxDeptRev) * 100)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Mobile Approvals & Edge Health */}
              <div className="lg:col-span-5 space-y-4">
                <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-2.5">
                  <div className="flex justify-between items-center">
                    <h3 className="font-bold text-sm">موافقات فورية (متزامنة مع الموبايل)</h3>
                    <Link href="/billing" className="text-xs text-brand font-bold hover:underline">الكل ←</Link>
                  </div>
                  {dash.pendingApprovals.length === 0 ? (
                    <p className="text-xs text-muted">لا توجد طلبات معلقة ✓</p>
                  ) : (
                    dash.pendingApprovals.slice(0, 3).map((req: any) => (
                      <div key={req.id} className="p-2.5 rounded-lg bg-elevated border border-line flex justify-between items-center gap-2 text-xs">
                        <span className="font-semibold truncate">{req.titleAr}</span>
                        <button
                          type="button"
                          onClick={() => apiRequest(`/api/v1/billing/approvals/${req.id}/decide`, { method: 'POST', body: { decision: 'APPROVED', channel: 'WEB_CONTROL_PANEL' } }).then(load)}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold shrink-0"
                        >
                          موافقة
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-2">
                  <h3 className="font-bold text-sm">الفروع والسيرفرات المحلية (Edge Nodes)</h3>
                  {dash.edgeNodes.map((n: any) => (
                    <div key={n.branchId} className="p-2.5 rounded-lg bg-elevated border border-line flex justify-between items-center text-xs">
                      <div>
                        <div className="font-bold">{n.nameAr}</div>
                        <div className="font-mono text-[11px] text-muted">{n.edgeNodeId}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 font-bold">متصل ✓</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

function StatCard({ label, value, sub, icon }: { label: string; value: string; sub: string; icon: string }) {
  return (
    <div className="bg-surface border border-line rounded-xl p-4 shadow-sm flex items-start justify-between gap-2">
      <div>
        <div className="text-xs text-muted">{label}</div>
        <div className="text-xl font-extrabold mt-1 tabular-nums">{value}</div>
        <div className="text-[11px] text-brand font-semibold mt-1">{sub}</div>
      </div>
      <div className="p-2 rounded-lg bg-brand-soft text-brand"><SvgIcon name={icon} size={18} /></div>
    </div>
  );
}
