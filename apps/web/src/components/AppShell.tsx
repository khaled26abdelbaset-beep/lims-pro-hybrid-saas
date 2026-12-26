'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useLims } from '@/context/LimsContext';
import { apiRequest } from '@/lib/api';
import { LogoMarkSvg, SvgIcon } from './SvgIcons';

const NAV_GROUPS = [
  {
    title: 'التشغيل الطبي اليومي',
    items: [
      { href: '/', label: 'لوحة القيادة وBI', icon: 'dashboard' },
      { href: '/reception', label: 'الاستقبال السريع', icon: 'reception' },
      { href: '/home-visits', label: 'الزيارات المنزلية', icon: 'mobile' },
      { href: '/samples', label: 'العينات ونقل الفروع', icon: 'samples' },
      { href: '/results', label: 'النتائج والاعتماد الطبي', icon: 'results' },
    ],
  },
  {
    title: 'الأرشيف والدليل والتسعير',
    items: [
      { href: '/archive', label: 'الأرشيف بالأولوية', icon: 'archive' },
      { href: '/catalog', label: 'دليل التحاليل الشامل (349+)', icon: 'catalog' },
      { href: '/pricing', label: 'إعادة التسعير الذكي', icon: 'pricing' },
    ],
  },
  {
    title: 'التعاقدات والمخازن والجودة',
    items: [
      { href: '/contracts', label: 'التعاقدات والأطباء والخارجي', icon: 'billing' },
      { href: '/inventory', label: 'المخازن والكيماويات BOM', icon: 'samples' },
      { href: '/quality', label: 'الجودة IQC والقيم الحرجة', icon: 'alert' },
    ],
  },
  {
    title: 'المالية والتنسيق والتسليم',
    items: [
      { href: '/report-designer', label: 'تنسيق الفاتورة والتقرير', icon: 'printer' },
      { href: '/billing', label: 'الخزينة والورديات والموافقات', icon: 'billing' },
      { href: '/notifications', label: 'واتساب ومتابعة المرضى', icon: 'qr' },
      { href: '/features', label: 'إدارة الميزات (مفعل / معطل)', icon: 'saas' },
      { href: '/saas', label: 'SaaS والمزامنة والتدقيق', icon: 'saas' },
    ],
  },
];

export function AppShell({ children, title }: { children: React.ReactNode; title: string }) {
  const { session, loadingSession, darkMode, setDarkMode, features, lastEvent, logout } = useLims();
  const pathname = usePathname();
  const router = useRouter();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [syncPending, setSyncPending] = useState(0);

  const dynamicAddonItems = [
    ...(features.doctorPortal ? [{ href: '/doctor-portal', label: 'بوابة الطبيب المحوّل', icon: 'results' }] : []),
    ...(features.familyWallet ? [{ href: '/family-wallet', label: 'محفظة العائلة والباقات', icon: 'reception' }] : []),
    ...(features.analyzerInterface ? [{ href: '/analyzers', label: 'ربط الأجهزة (ASTM/HL7)', icon: 'samples' }] : []),
    ...(features.whatsappCloudAndPayments ? [{ href: '/online-payments', label: 'واتساب والدفع الإلكتروني', icon: 'billing' }] : []),
  ];

  const resolvedNavGroups =
    dynamicAddonItems.length > 0
      ? [...NAV_GROUPS, { title: 'الميزات الإضافية المفعّلة ⚡', items: dynamicAddonItems }]
      : NAV_GROUPS;

  useEffect(() => {
    if (!loadingSession && !session) {
      router.replace('/login');
    }
  }, [loadingSession, session, router]);

  useEffect(() => {
    if (!session) return;
    apiRequest('/api/v1/sync/status').then((s) => setSyncPending(s.pendingCount ?? 0)).catch(() => {});
  }, [session, pathname, lastEvent?.id]);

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

  if (loadingSession || !session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas text-sm text-muted">
        جارٍ تحميل منظومة LIMS Pro...
      </div>
    );
  }

  const flatItems = resolvedNavGroups.flatMap((g) => g.items);

  return (
    <div className="min-h-screen flex bg-canvas text-ink">
      {/* Persistent ISO Eye-Comfort Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-surface border-l border-line">
        <div className="p-4 border-b border-line flex items-center gap-2.5">
          <LogoMarkSvg size={32} className="text-brand shrink-0" />
          <div className="min-w-0">
            <div className="font-extrabold text-sm truncate">{session.tenant?.nameAr}</div>
            <div className="text-[11px] text-brand font-semibold">ISO 15189 • Hybrid SaaS</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-4">
          {resolvedNavGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              <div className="px-2.5 text-[11px] font-bold text-muted">{group.title}</div>
              {group.items.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition ${
                      active
                        ? 'bg-brand text-white shadow-sm'
                        : 'text-muted hover:bg-elevated hover:text-ink'
                    }`}
                  >
                    <SvgIcon name={item.icon} size={15} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-line text-xs space-y-2">
          <div className="px-2">
            <div className="font-bold truncate">{session.user?.fullNameAr}</div>
            <div className="text-[11px] text-muted">{session.user?.roleCode} • {session.branch?.code}</div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full py-1.5 rounded-lg border border-line bg-elevated hover:border-red-400 text-xs font-semibold"
          >
            تسجيل الخروج
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-surface border-b border-line px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenu((v) => !v)}
              className="lg:hidden px-2.5 py-1.5 rounded-lg bg-elevated border border-line text-xs font-bold"
            >
              القائمة ☰
            </button>
            <h1 className="font-extrabold text-sm md:text-base">{title}</h1>
            <span className="hidden sm:inline-flex text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 font-bold">
              Edge متصل ✓ • متصل بتطبيق الموبايل حياً
            </span>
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
              onClick={() => apiRequest('/api/v1/sync/flush', { method: 'POST' }).then(() => setSyncPending(0))}
              className="text-xs px-2.5 py-1.5 rounded-lg bg-brand-soft text-brand font-bold flex items-center gap-1"
            >
              <SvgIcon name="sync" size={13} /> مزامنة ({syncPending})
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="p-2 rounded-lg bg-elevated border border-line hover:border-brand"
              title="الوضع النهاري / الليلي المريح للعين"
            >
              <SvgIcon name={darkMode ? 'sun' : 'moon'} size={15} />
            </button>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenu && (
          <div className="lg:hidden bg-surface border-b border-line p-3 grid grid-cols-2 gap-1.5">
            {flatItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenu(false)}
                className={`px-3 py-2 rounded-lg text-xs font-bold ${
                  pathname === item.href ? 'bg-brand text-white' : 'bg-elevated text-ink'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </div>
        )}

        {/* Live Mobile/System Command Banner */}
        {lastEvent && (
          <div className="mx-4 mt-3 px-4 py-2 rounded-xl bg-brand-soft/60 border border-brand/30 text-brand text-xs font-bold flex flex-wrap justify-between items-center gap-2">
            <span>
              ⚡ تحديث فوري ({lastEvent.channel === 'MOBILE_ADMIN_APP' ? 'أمر من تطبيق الموبايل الإداري' : 'النظام'}): {lastEvent.summaryAr}
            </span>
            <span className="text-[11px] opacity-80 tabular-nums">
              {new Date(lastEvent.timestamp).toLocaleTimeString('ar-EG')}
            </span>
          </div>
        )}

        <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {/* Ctrl+K Command Palette jumping across all 15 pages */}
      {cmdOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center pt-16 p-4" onClick={() => setCmdOpen(false)}>
          <div className="w-full max-w-md bg-surface border border-line rounded-xl p-3 shadow-xl space-y-1 max-h-[75vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="text-xs font-bold text-muted px-2 pb-1">الانتقال السريع لأي صفحة (Ctrl+K)</div>
            {flatItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setCmdOpen(false)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-elevated text-xs font-bold"
              >
                <SvgIcon name={item.icon} size={15} className="text-brand" />
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
