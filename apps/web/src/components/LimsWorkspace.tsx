'use client';

import React, { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { LogoMarkSvg, SvgIcon } from './SvgIcons';
import { ReceptionModule } from './ReceptionModule';
import { ArchiveModule } from './ArchiveModule';
import { RepricingModule } from './RepricingModule';
import { SamplesAndResultsModule } from './SamplesAndResultsModule';

type TabKey = 'dashboard' | 'reception' | 'samples' | 'results' | 'archive' | 'pricing' | 'billing' | 'saas';

export function LimsWorkspace() {
  const [session, setSession] = useState<any>(null);
  const [username, setUsername] = useState('owner');
  const [password, setPassword] = useState('Admin@123');
  const [loginErr, setLoginErr] = useState('');
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [darkMode, setDarkMode] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [dashboard, setDashboard] = useState<any>(null);
  const [syncStatus, setSyncStatus] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [tenants, setTenants] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function refreshAll() {
    const [dash, sync] = await Promise.all([
      apiRequest('/api/v1/billing/dashboard'),
      apiRequest('/api/v1/sync/status'),
    ]);
    setDashboard(dash);
    setSyncStatus(sync);
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginErr('');
    try {
      const res = await apiRequest('/api/v1/auth/login', {
        method: 'POST',
        token: null,
        body: { username, password, tenantSlug: 'alnoor-lab' },
      });
      localStorage.setItem('lims_token', res.accessToken);
      setSession(res);
      await refreshAll();
    } catch (err: any) {
      setLoginErr(err.message || 'فشل تسجيل الدخول');
    }
  }

  useEffect(() => {
    if (!session) return;
    if (activeTab === 'billing') {
      apiRequest('/api/v1/billing/shifts').then(setShifts).catch(() => {});
    }
    if (activeTab === 'saas') {
      apiRequest('/api/v1/tenants').then(setTenants).catch(() => {});
      apiRequest('/api/v1/audit').then(setAuditLogs).catch(() => {});
    }
  }, [activeTab, session]);

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-canvas">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-md bg-surface border border-line rounded-2xl p-7 shadow-sm space-y-5"
        >
          <div className="flex items-center gap-3">
            <LogoMarkSvg size={40} className="text-brand" />
            <div>
              <h1 className="text-lg font-extrabold">منظومة LIMS Pro الهجينة</h1>
              <p className="text-xs text-muted">ISO 15189 Clinical Lab OS • Hybrid Local + Cloud SaaS</p>
            </div>
          </div>

          {loginErr && <div className="p-2.5 rounded-lg bg-red-50 text-red-700 text-xs">{loginErr}</div>}

          <div className="space-y-3">
            <label className="block text-xs font-semibold">
              اسم المستخدم
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-1 w-full px-3.5 py-2.5 rounded-lg bg-elevated border border-line text-sm"
              />
            </label>
            <label className="block text-xs font-semibold">
              كلمة المرور
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full px-3.5 py-2.5 rounded-lg bg-elevated border border-line text-sm"
              />
            </label>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-brand hover:bg-brand-hover text-white font-bold text-sm transition"
          >
            تسجيل الدخول للمعمل
          </button>

          <div className="text-[11px] text-muted bg-elevated p-3 rounded-lg border border-line space-y-1">
            <div className="font-bold text-ink">حسابات التجربة الجاهزة (كلمة المرور: Admin@123):</div>
            <div><code>owner</code> (مدير المعمل) • <code>superadmin</code> (منصة SaaS) • <code>consultant</code> (استشاري) • <code>reception</code> (استقبال)</div>
          </div>
        </form>
      </div>
    );
  }

  const navItems: Array<{ key: TabKey; label: string; icon: string }> = [
    { key: 'dashboard', label: 'لوحة القيادة', icon: 'dashboard' },
    { key: 'reception', label: 'الاستقبال السريع', icon: 'reception' },
    { key: 'samples', label: 'العينات والباركود', icon: 'samples' },
    { key: 'results', label: 'النتائج والاعتماد', icon: 'results' },
    { key: 'archive', label: 'الأرشيف بالأولوية', icon: 'archive' },
    { key: 'pricing', label: 'إعادة التسعير', icon: 'pricing' },
    { key: 'billing', label: 'الخزينة والموافقات', icon: 'billing' },
    { key: 'saas', label: 'SaaS والمزامنة والتدقيق', icon: 'saas' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-canvas">
      {/* Top ISO Ergonomic Navigation Bar */}
      <header className="sticky top-0 z-30 bg-surface border-b border-line px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <LogoMarkSvg size={32} className="text-brand" />
          <div>
            <div className="font-extrabold text-sm">{session.tenant?.nameAr}</div>
            <div className="text-[11px] text-muted flex items-center gap-2">
              <span>{session.branch?.nameAr}</span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 font-semibold">
                {session.appMode?.toUpperCase()} • ترخيص Ed25519 نشط ✓
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="text-xs px-3 py-1.5 rounded-lg bg-elevated border border-line text-muted hover:border-brand flex items-center gap-1.5"
          >
            <SvgIcon name="search" size={14} /> انتقال سريع <kbd className="font-mono text-[10px]">Ctrl+K</kbd>
          </button>
          <button
            type="button"
            onClick={() => apiRequest('/api/v1/sync/flush', { method: 'POST' }).then(refreshAll)}
            className="text-xs px-3 py-1.5 rounded-lg bg-brand-soft text-brand font-semibold flex items-center gap-1.5"
            title="مزامنة السحابة الآن"
          >
            <SvgIcon name="sync" size={14} />
            مزامنة ({syncStatus?.pendingCount ?? 0} معلق)
          </button>
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="p-2 rounded-lg bg-elevated border border-line hover:border-brand"
            title="تبديل الإضاءة المريحة للعين (نهاري / ليلي)"
          >
            <SvgIcon name={darkMode ? 'sun' : 'moon'} size={16} />
          </button>
        </div>
      </header>

      {/* Main Navigation Strip */}
      <nav className="bg-surface border-b border-line px-4 py-1.5 flex overflow-x-auto gap-1.5">
        {navItems.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setActiveTab(item.key)}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap flex items-center gap-2 transition ${
              activeTab === item.key
                ? 'bg-brand text-white shadow-sm'
                : 'text-muted hover:bg-elevated hover:text-ink'
            }`}
          >
            <SvgIcon name={item.icon} size={15} />
            {item.label}
          </button>
        ))}
      </nav>

      {/* Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6">
        {activeTab === 'dashboard' && dashboard && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard label="إجمالي الإيرادات المحصّلة" value={`${dashboard.kpis.totalRevenue.toLocaleString()} ج.م`} sub={`اليوم: ${dashboard.kpis.todayRevenue} ج.م`} icon="billing" />
              <KpiCard label="إجمالي الزيارات المؤرشفة" value={String(dashboard.kpis.totalVisitsCount)} sub={`اليوم: ${dashboard.kpis.todayVisitsCount} زيارة`} icon="reception" />
              <KpiCard label="تحاليل نشطة بالقاعدة" value={String(dashboard.kpis.activeTestsCount)} sub="16 قسماً طبياً + اختصارات" icon="catalog" />
              <KpiCard label="متبقي آجل / موافقات معلقة" value={`${dashboard.kpis.totalDueBalance} ج.م`} sub={`${dashboard.pendingApprovals.length} طلب موافقة للموبايل`} icon="mobile" />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-2">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <SvgIcon name="mobile" className="text-brand" />
                  طلبات الموافقة الفورية (متزامنة مع تطبيق الموبايل الإداري)
                </h3>
                {dashboard.pendingApprovals.length === 0 ? (
                  <p className="text-xs text-muted py-4">لا توجد طلبات موافقة معلقة حالياً ✓</p>
                ) : (
                  dashboard.pendingApprovals.map((req: any) => (
                    <div key={req.id} className="p-3 rounded-lg bg-elevated border border-line flex justify-between items-center gap-2 text-xs">
                      <div>
                        <div className="font-bold">{req.titleAr}</div>
                        <div className="text-muted">{req.details?.reason}</div>
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            apiRequest(`/api/v1/billing/approvals/${req.id}/decide`, {
                              method: 'POST',
                              body: { decision: 'APPROVED', channel: 'WEB_CONTROL_PANEL' },
                            }).then(refreshAll)
                          }
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold"
                        >
                          موافقة
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            apiRequest(`/api/v1/billing/approvals/${req.id}/decide`, {
                              method: 'POST',
                              body: { decision: 'REJECTED', channel: 'WEB_CONTROL_PANEL' },
                            }).then(refreshAll)
                          }
                          className="px-2.5 py-1 rounded bg-red-600 text-white font-bold"
                        >
                          رفض
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-2">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <SvgIcon name="saas" className="text-brand" />
                  حالة السيرفرات المحلية والمزامنة الهجينة (Edge Nodes)
                </h3>
                {dashboard.edgeNodes.map((n: any) => (
                  <div key={n.branchId} className="p-3 rounded-lg bg-elevated border border-line flex justify-between items-center text-xs">
                    <div>
                      <div className="font-bold">{n.nameAr}</div>
                      <div className="font-mono text-muted">{n.edgeNodeId}</div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 font-bold">
                      متصل ✓
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'reception' && <ReceptionModule onRefreshDashboard={refreshAll} />}
        {activeTab === 'samples' && <SamplesAndResultsModule mode="samples" />}
        {activeTab === 'results' && <SamplesAndResultsModule mode="results" />}
        {activeTab === 'archive' && <ArchiveModule />}
        {activeTab === 'pricing' && <RepricingModule />}

        {activeTab === 'billing' && (
          <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
            <div className="flex justify-between items-center">
              <h2 className="font-bold text-base">الخزينة والورديات (Z-Report)</h2>
              <button
                type="button"
                onClick={() => apiRequest('/api/v1/billing/shifts/open', { method: 'POST', body: { openingBalance: 500 } }).then(() => apiRequest('/api/v1/billing/shifts').then(setShifts))}
                className="px-3 py-1.5 rounded-lg bg-brand text-white text-xs font-bold"
              >
                + فتح وردية جديدة
              </button>
            </div>
            <div className="divide-y divide-line text-xs">
              {shifts.map((sh) => (
                <div key={sh.id} className="py-3 flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <div className="font-bold">{sh.cashier?.fullNameAr} — {sh.branch?.nameAr}</div>
                    <div className="text-muted tabular-nums">
                      الافتتاحي: {sh.openingBalance} ج.م • المتوقع بالخزينة: <strong>{sh.expectedCash} ج.م</strong> • الحالة: {sh.status}
                    </div>
                  </div>
                  {sh.status === 'OPEN' && (
                    <button
                      type="button"
                      onClick={() =>
                        apiRequest(`/api/v1/billing/shifts/${sh.id}/close`, {
                          method: 'POST',
                          body: { countedCash: sh.expectedCash },
                        }).then(() => apiRequest('/api/v1/billing/shifts').then(setShifts))
                      }
                      className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold"
                    >
                      إغلاق ومطابقة الوردية
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'saas' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
              <h2 className="font-bold text-sm">المعامل المشتركة بمنصة الـ SaaS ({tenants.length})</h2>
              {tenants.map((t) => (
                <div key={t.id} className="p-3 rounded-lg bg-elevated border border-line text-xs space-y-1">
                  <div className="flex justify-between font-bold">
                    <span>{t.nameAr}</span>
                    <span className="text-brand">{t.planCode} • {t.licenseMode}</span>
                  </div>
                  <div className="text-muted">
                    نطاق فرعي: <code>{t.subdomain}.lims.app</code> • تحاليل: {t.counts?.tests} • زيارات: {t.counts?.visits}
                  </div>
                </div>
              ))}
            </div>
            <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
              <h2 className="font-bold text-sm">سجل التدقيق غير القابل للتعديل (Immutable Audit Trail)</h2>
              <div className="max-h-80 overflow-y-auto divide-y divide-line text-xs">
                {auditLogs.slice(0, 20).map((log) => (
                  <div key={log.id} className="py-2 flex justify-between gap-2">
                    <div>
                      <span className="font-bold text-brand">{log.action}</span>{' '}
                      <span className="text-muted">({log.entityType})</span>
                      <div className="text-[11px] text-muted">{log.actorName} • قناة: {log.channel}</div>
                    </div>
                    <span className="text-[11px] text-muted tabular-nums">
                      {new Date(log.createdAt).toLocaleTimeString('ar-EG')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Ctrl+K Quick Command Palette */}
      {cmdOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center pt-20 p-4" onClick={() => setCmdOpen(false)}>
          <div className="w-full max-w-md bg-surface border border-line rounded-xl p-3 shadow-xl space-y-2" onClick={(e) => e.stopPropagation()}>
            <div className="text-xs font-bold text-muted px-2">الانتقال السريع (Command Palette — Ctrl+K)</div>
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveTab(item.key);
                  setCmdOpen(false);
                }}
                className="w-full text-right px-3 py-2 rounded-lg hover:bg-elevated text-sm font-semibold flex items-center gap-2"
              >
                <SvgIcon name={item.icon} size={16} className="text-brand" />
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function KpiCard({ label, value, sub, icon }: { label: string; value: string; sub: string; icon: string }) {
  return (
    <div className="bg-surface border border-line rounded-xl p-4 shadow-sm flex items-start justify-between gap-3">
      <div>
        <div className="text-xs text-muted">{label}</div>
        <div className="text-xl font-extrabold mt-1 tabular-nums">{value}</div>
        <div className="text-[11px] text-brand font-semibold mt-1">{sub}</div>
      </div>
      <div className="p-2.5 rounded-lg bg-brand-soft text-brand">
        <SvgIcon name={icon} size={20} />
      </div>
    </div>
  );
}
