'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { SvgIcon } from '@/components/SvgIcons';
import { useLims } from '@/context/LimsContext';
import { apiRequest } from '@/lib/api';

interface FeatureItem {
  key: string;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  category: 'CLINICAL' | 'GROWTH' | 'INTEGRATION' | 'FINTECH';
  route: string;
  enabled: boolean;
}

const CATEGORY_LABELS: Record<string, { label: string; badgeClass: string }> = {
  CLINICAL: { label: 'ميزة إكلينيكية', badgeClass: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300' },
  GROWTH: { label: 'نمو وولاء العملاء', badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' },
  INTEGRATION: { label: 'ربط الأجهزة والأنظمة', badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300' },
  FINTECH: { label: 'دفع إلكتروني وأتمتة', badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' },
};

export default function FeaturesControlPanelPage() {
  const { liveVersion, refreshFeatures } = useLims();
  const [catalog, setCatalog] = useState<FeatureItem[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');

  async function load() {
    const res = await apiRequest('/api/v1/tenants/features');
    setCatalog(res.catalog ?? []);
  }

  useEffect(() => {
    load().catch(() => {});
  }, [liveVersion]);

  async function toggleFeature(key: string, nextVal: boolean, titleAr: string) {
    setBusyKey(key);
    setFeedback('');
    try {
      const res = await apiRequest('/api/v1/tenants/features', {
        method: 'PATCH',
        body: { flags: { [key]: nextVal }, channel: 'WEB' },
      });
      setCatalog(res.catalog ?? []);
      await refreshFeatures();
      setFeedback(`✓ تم ${nextVal ? 'تفعيل' : 'تعطيل'} ميزة "${titleAr}" ومزامنتها فوراً مع القائمة وتطبيق الموبايل!`);
    } catch (err: any) {
      setFeedback(`⚠️ ${err?.message ?? 'تأكد أن حسابك بصلاحية مدير المعمل (LAB_OWNER)'}`);
    } finally {
      setBusyKey(null);
    }
  }

  const enabledCount = catalog.filter((c) => c.enabled).length;

  return (
    <AppShell title="لوحة التحكم بالميزات والباقات الإضافية (مُفعّل / غير مُفعّل)">
      <div className="space-y-5">
        <div className="bg-surface border border-line rounded-xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-extrabold flex items-center gap-2">
              <SvgIcon name="saas" className="text-brand" />
              التحكم المركزي في تفعيل وتعطيل الميزات المتقدمة
            </h2>
            <p className="text-xs text-muted max-w-2xl leading-relaxed">
              كل ميزة مبنية وجاهزة للعمل بالكامل على قاعدة البيانات — يمكنك تشغيلها (<strong>مُفعّل</strong>) فتظهر فوراً في القائمة الجانبية، أو إيقافها (<strong>غير مُفعّل</strong>) فتختفي تماماً للحفاظ على بساطة واجهة المعمل. كما يمكنك التحكم فيها بنفس اللحظة من تطبيق الموبايل الإداري.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 font-bold">
              مُفعّل: {enabledCount}
            </span>
            <span className="px-3 py-1.5 rounded-full bg-elevated border border-line text-muted font-bold">
              غير مُفعّل: {Math.max(0, catalog.length - enabledCount)}
            </span>
          </div>
        </div>

        {feedback && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
            {feedback}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {catalog.map((item) => {
            const cat = CATEGORY_LABELS[item.category] ?? CATEGORY_LABELS.CLINICAL;
            const isBusy = busyKey === item.key;
            return (
              <div
                key={item.key}
                className={`bg-surface rounded-xl p-4 shadow-sm border transition flex flex-col justify-between gap-4 ${
                  item.enabled ? 'border-brand/50 ring-1 ring-brand/15' : 'border-line opacity-90'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${cat.badgeClass}`}>
                          {cat.label}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                            item.enabled
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                              : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {item.enabled ? '● مُفعّل (ON)' : '○ غير مُفعّل (OFF)'}
                        </span>
                      </div>
                      <h3 className="font-extrabold text-sm">{item.titleAr}</h3>
                      <div className="text-[11px] font-mono text-muted">{item.titleEn}</div>
                    </div>

                    {/* Crisp Interactive Toggle Switch */}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => toggleFeature(item.key, !item.enabled, item.titleAr)}
                      aria-label={`تبديل ${item.titleAr}`}
                      className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                        item.enabled ? 'bg-brand' : 'bg-slate-300 dark:bg-slate-700'
                      } ${isBusy ? 'opacity-50' : ''}`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition duration-200 ${
                          item.enabled ? '-translate-x-6' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <p className="text-xs text-muted leading-relaxed">{item.descriptionAr}</p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-line text-xs">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => toggleFeature(item.key, !item.enabled, item.titleAr)}
                    className={`px-3 py-1.5 rounded-lg font-bold transition ${
                      item.enabled
                        ? 'bg-elevated border border-line text-muted hover:border-red-400 hover:text-red-600'
                        : 'bg-brand text-white hover:bg-brand-hover'
                    }`}
                  >
                    {isBusy ? 'جارٍ التحديث...' : item.enabled ? 'تعطيل الميزة' : 'تفعيل الميزة الآن ✓'}
                  </button>

                  {item.enabled ? (
                    <Link href={item.route} className="text-brand font-bold hover:underline">
                      فتح شاشة الميزة ←
                    </Link>
                  ) : (
                    <span className="text-[11px] text-muted">مخفية من القائمة الجانبية</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
