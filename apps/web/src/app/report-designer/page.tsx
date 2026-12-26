'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { SvgIcon } from '@/components/SvgIcons';
import { useLims } from '@/context/LimsContext';
import { apiRequest, API_BASE_URL } from '@/lib/api';

interface BrandingForm {
  nameAr: string;
  nameEn: string;
  logoDataUrl: string;
  signatureDataUrl: string;
  stampDataUrl: string;
  primaryColor: string;
  accentColor: string;
  phone: string;
  hotline: string;
  whatsappNumber: string;
  addressAr: string;
  addressEn: string;
  labOwnerNameAr: string;
  labOwnerNameEn: string;
  labOwnerQualificationsAr: string;
  labOwnerQualificationsEn: string;
  labOwnerLicenseNo: string;
  consultantNameAr: string;
  consultantQualificationsAr: string;
  showSignature: boolean;
  showStamp: boolean;
  showRangeGauge: boolean;
  showPreviousResult: boolean;
  showAutoComments: boolean;
  defaultLetterhead: boolean;
  reportFooterAr: string;
  invoiceFooterAr: string;
  whatsappInvoiceTemplate: string;
  whatsappResultTemplate: string;
}

const DEFAULT_FORM: BrandingForm = {
  nameAr: '',
  nameEn: '',
  logoDataUrl: '',
  signatureDataUrl: '',
  stampDataUrl: '',
  primaryColor: '#0F766E',
  accentColor: '#0369A1',
  phone: '',
  hotline: '',
  whatsappNumber: '',
  addressAr: '',
  addressEn: '',
  labOwnerNameAr: '',
  labOwnerNameEn: '',
  labOwnerQualificationsAr: '',
  labOwnerQualificationsEn: '',
  labOwnerLicenseNo: '',
  consultantNameAr: '',
  consultantQualificationsAr: '',
  showSignature: true,
  showStamp: true,
  showRangeGauge: true,
  showPreviousResult: true,
  showAutoComments: true,
  defaultLetterhead: true,
  reportFooterAr: '',
  invoiceFooterAr: '',
  whatsappInvoiceTemplate: '',
  whatsappResultTemplate: '',
};

const BRAND_PRESETS = [
  { name: 'Medical Teal (ISO)', primary: '#0F766E', accent: '#0369A1' },
  { name: 'Royal Clinical Blue', primary: '#1D4ED8', accent: '#0F766E' },
  { name: 'Emerald Care', primary: '#047857', accent: '#0284C7' },
  { name: 'Deep Navy Reference', primary: '#1E3A8A', accent: '#0EA5E9' },
  { name: 'Burgundy Pathology', primary: '#881337', accent: '#0F766E' },
];

export default function ReportDesignerPage() {
  const { liveVersion, features } = useLims();
  const [form, setForm] = useState<BrandingForm>(DEFAULT_FORM);
  const [activeTab, setActiveTab] = useState<'brand' | 'owner' | 'layout' | 'whatsapp'>('brand');
  const [previewMode, setPreviewMode] = useState<'report' | 'invoice'>('report');
  const [previewLetterhead, setPreviewLetterhead] = useState(true);
  const [visits, setVisits] = useState<any[]>([]);
  const [selectedVisitId, setSelectedVisitId] = useState('');
  const [previewNonce, setPreviewNonce] = useState(1);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  async function loadData() {
    const [tenant, visitsData] = await Promise.all([
      apiRequest('/api/v1/tenants/current'),
      apiRequest('/api/v1/visits'),
    ]);
    const b = (tenant?.brandingConfig ?? {}) as Record<string, any>;
    setForm({
      nameAr: tenant?.nameAr ?? '',
      nameEn: tenant?.nameEn ?? '',
      logoDataUrl: b.logoDataUrl ?? '',
      signatureDataUrl: b.signatureDataUrl ?? '',
      stampDataUrl: b.stampDataUrl ?? '',
      primaryColor: b.primaryColor ?? '#0F766E',
      accentColor: b.accentColor ?? '#0369A1',
      phone: b.phone ?? '',
      hotline: b.hotline ?? '',
      whatsappNumber: b.whatsappNumber ?? '',
      addressAr: b.addressAr ?? '',
      addressEn: b.addressEn ?? '',
      labOwnerNameAr: b.labOwnerNameAr ?? '',
      labOwnerNameEn: b.labOwnerNameEn ?? '',
      labOwnerQualificationsAr: b.labOwnerQualificationsAr ?? '',
      labOwnerQualificationsEn: b.labOwnerQualificationsEn ?? '',
      labOwnerLicenseNo: b.labOwnerLicenseNo ?? '',
      consultantNameAr: b.consultantNameAr ?? '',
      consultantQualificationsAr: b.consultantQualificationsAr ?? '',
      showSignature: b.showSignature !== false,
      showStamp: b.showStamp !== false,
      showRangeGauge: b.showRangeGauge !== false,
      showPreviousResult: b.showPreviousResult !== false,
      showAutoComments: b.showAutoComments !== false,
      defaultLetterhead: b.defaultLetterhead !== false,
      reportFooterAr: b.reportFooterAr ?? '',
      invoiceFooterAr: b.invoiceFooterAr ?? '',
      whatsappInvoiceTemplate: b.whatsappInvoiceTemplate ?? '',
      whatsappResultTemplate: b.whatsappResultTemplate ?? '',
    });
    setPreviewLetterhead(b.defaultLetterhead !== false);
    setVisits(visitsData ?? []);
    if (!selectedVisitId && visitsData?.[0]?.id) {
      setSelectedVisitId(visitsData[0].id);
    }
  }

  useEffect(() => {
    loadData().catch(() => {});
  }, [liveVersion]);

  function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      setFeedback('⚠️ حجم الشعار كبير جداً — يرجى اختيار صورة أقل من 1.5 ميجابايت');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, logoDataUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSave() {
    setSaving(true);
    setFeedback('');
    try {
      const { nameAr, nameEn, ...brandingConfig } = form;
      await apiRequest('/api/v1/tenants/branding', {
        method: 'PATCH',
        body: { nameAr, nameEn, brandingConfig, channel: 'WEB' },
      });
      setPreviewNonce((n) => n + 1);
      setFeedback('✓ تم حفظ تنسيق الفاتورة والتقرير الطبي وهوية المعمل ومزامنتها فوراً!');
    } catch (err: any) {
      setFeedback(`⚠️ تعذّر الحفظ: ${err?.message ?? 'تأكد من صلاحية مدير المعمل'}`);
    } finally {
      setSaving(false);
    }
  }

  const previewUrl = selectedVisitId
    ? `${API_BASE_URL}/api/v1/reports/visit/${selectedVisitId}/${previewMode === 'report' ? 'html' : 'invoice-html'}?letterhead=${previewLetterhead}&v=${previewNonce}`
    : '';

  return (
    <AppShell title="استوديو تنسيق الفاتورة والتقرير الطبي وهوية المعمل">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Right Column: Configuration Controls */}
        <div className="xl:col-span-5 space-y-4">
          <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
              <div>
                <h2 className="font-bold text-sm flex items-center gap-2">
                  <SvgIcon name="printer" className="text-brand" />
                  تخصيص التقرير والفاتورة والواتساب
                </h2>
                <p className="text-[11px] text-muted mt-0.5">
                  تحكم كامل في اللوجو، بيانات صاحب المعمل، الدرجة العلمية، التوقيع، الختم، وقوالب واتساب
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <SvgIcon name="check" size={14} />
                {saving ? 'جارٍ الحفظ...' : 'حفظ وتحديث المعاينة'}
              </button>
            </div>

            {feedback && (
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                {feedback}
              </div>
            )}

            {/* Section Tabs */}
            <div className="grid grid-cols-4 gap-1.5 bg-elevated p-1 rounded-xl border border-line text-[11px] font-bold">
              {[
                { id: 'brand', label: 'اللوجو والهوية' },
                { id: 'owner', label: 'صاحب المعمل' },
                { id: 'layout', label: 'التقرير والفاتورة' },
                { id: 'whatsapp', label: 'قوالب واتساب' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id as any)}
                  className={`py-2 px-2 rounded-lg transition ${
                    activeTab === t.id ? 'bg-brand text-white shadow-sm' : 'text-muted hover:text-ink'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Tab 1: Brand Identity & Logo */}
            {activeTab === 'brand' && (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-lg bg-elevated border border-line flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {form.logoDataUrl ? (
                      <img
                        src={form.logoDataUrl}
                        alt="Lab Logo"
                        className="w-14 h-14 object-contain rounded-lg bg-white border border-line p-1"
                      />
                    ) : (
                      <div
                        className="w-14 h-14 rounded-lg flex items-center justify-center text-white font-bold"
                        style={{ background: form.primaryColor }}
                      >
                        LOGO
                      </div>
                    )}
                    <div>
                      <div className="font-bold">شعار المعمل الرسمي (Lab Logo)</div>
                      <div className="text-[11px] text-muted">PNG أو SVG شفاف — يظهر في الفاتورة والتقرير وبوابة المريض</div>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="px-3 py-1.5 rounded-lg bg-brand text-white font-bold cursor-pointer text-center">
                      رفع شعار
                      <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                    </label>
                    {form.logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, logoDataUrl: '' })}
                        className="text-[11px] text-red-600 font-semibold"
                      >
                        إزالة الشعار
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="font-bold">اسم المعمل بالعربي</span>
                    <input
                      value={form.nameAr}
                      onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-elevated border border-line"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold">اسم المعمل بالإنجليزي</span>
                    <input
                      value={form.nameEn}
                      onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-elevated border border-line"
                      dir="ltr"
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <span className="font-bold block">ألوان الهوية البصرية (ISO Clinical Palettes)</span>
                  <div className="flex flex-wrap gap-1.5">
                    {BRAND_PRESETS.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => setForm({ ...form, primaryColor: p.primary, accentColor: p.accent })}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-line bg-elevated hover:border-brand"
                      >
                        <span className="w-3.5 h-3.5 rounded-full" style={{ background: p.primary }} />
                        <span>{p.name}</span>
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <label className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-elevated border border-line">
                      <span>اللون الأساسي</span>
                      <input
                        type="color"
                        value={form.primaryColor}
                        onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
                        className="w-7 h-6 rounded cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-elevated border border-line">
                      <span>اللون الثانوي</span>
                      <input
                        type="color"
                        value={form.accentColor}
                        onChange={(e) => setForm({ ...form, accentColor: e.target.value })}
                        className="w-7 h-6 rounded cursor-pointer"
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1">
                    <span className="font-bold">الخط الساخن</span>
                    <input
                      value={form.hotline}
                      onChange={(e) => setForm({ ...form, hotline: e.target.value })}
                      placeholder="19888"
                      className="w-full px-2.5 py-2 rounded-lg bg-elevated border border-line font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold">واتساب المعمل</span>
                    <input
                      value={form.whatsappNumber}
                      onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                      placeholder="01005558899"
                      className="w-full px-2.5 py-2 rounded-lg bg-elevated border border-line font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold">هواتف إضافية</span>
                    <input
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg bg-elevated border border-line"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="font-bold">عنوان الفرع الرئيسي بالعربي</span>
                  <input
                    value={form.addressAr}
                    onChange={(e) => setForm({ ...form, addressAr: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-elevated border border-line"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-bold">عنوان الفرع بالإنجليزي</span>
                  <input
                    value={form.addressEn}
                    onChange={(e) => setForm({ ...form, addressEn: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-elevated border border-line"
                    dir="ltr"
                  />
                </label>
              </div>
            )}

            {/* Tab 2: Lab Owner & Medical Director Qualifications */}
            {activeTab === 'owner' && (
              <div className="space-y-3 text-xs">
                <div className="p-2.5 rounded-lg bg-brand-soft/40 border border-brand/20 text-[11px] leading-relaxed">
                  تظهر هذه البيانات الرسمية في تذييل كل تقرير طبي معتمد وفاتورة مريض لتعزيز الثقة والمصداقية القانونية والطبية أمام الأطباء والمرضى.
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="font-bold">اسم الدكتور صاحب / مدير المعمل (عربي)</span>
                    <input
                      value={form.labOwnerNameAr}
                      onChange={(e) => setForm({ ...form, labOwnerNameAr: e.target.value })}
                      placeholder="أ.د. خالد عبدالباسط"
                      className="w-full px-3 py-2 rounded-lg bg-elevated border border-line"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold">الاسم بالإنجليزي</span>
                    <input
                      value={form.labOwnerNameEn}
                      onChange={(e) => setForm({ ...form, labOwnerNameEn: e.target.value })}
                      placeholder="Prof. Dr. Khaled Abdelbaset"
                      className="w-full px-3 py-2 rounded-lg bg-elevated border border-line"
                      dir="ltr"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="font-bold">المؤهلات العلمية والدرجات الحاصل عليها (عربي)</span>
                  <textarea
                    rows={2}
                    value={form.labOwnerQualificationsAr}
                    onChange={(e) => setForm({ ...form, labOwnerQualificationsAr: e.target.value })}
                    placeholder="دكتوراه الباثولوجيا الإكلينيكية والكيميائية — كلية الطب جامعة القاهرة | زميل الكلية الملكية..."
                    className="w-full px-3 py-2 rounded-lg bg-elevated border border-line"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-bold">المؤهلات والدرجات العلمية (إنجليزي)</span>
                  <textarea
                    rows={2}
                    value={form.labOwnerQualificationsEn}
                    onChange={(e) => setForm({ ...form, labOwnerQualificationsEn: e.target.value })}
                    placeholder="MD, PhD Clinical & Chemical Pathology — Fellow FRCPath"
                    className="w-full px-3 py-2 rounded-lg bg-elevated border border-line"
                    dir="ltr"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-bold">رقم ترخيص وزارة الصحة ونقابة الأطباء</span>
                  <input
                    value={form.labOwnerLicenseNo}
                    onChange={(e) => setForm({ ...form, labOwnerLicenseNo: e.target.value })}
                    placeholder="ترخيص وزارة الصحة رقم 48291 / نقابة الأطباء 115042"
                    className="w-full px-3 py-2 rounded-lg bg-elevated border border-line"
                  />
                </label>

                <div className="pt-2 border-t border-line grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="font-bold">اسم الاستشاري المراجع (اختياري)</span>
                    <input
                      value={form.consultantNameAr}
                      onChange={(e) => setForm({ ...form, consultantNameAr: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-elevated border border-line"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold">تخصص ودرجة الاستشاري</span>
                    <input
                      value={form.consultantQualificationsAr}
                      onChange={(e) => setForm({ ...form, consultantQualificationsAr: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-elevated border border-line"
                    />
                  </label>
                </div>

                {features.customSignatureStampUpload && (
                  <div className="pt-2 border-t border-line grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <div className="p-2.5 rounded-lg bg-elevated border border-line space-y-2">
                      <div className="font-bold">صورة التوقيع الحقيقي للطبيب (PNG)</div>
                      {form.signatureDataUrl && (
                        <img
                          src={form.signatureDataUrl}
                          alt="Signature"
                          className="h-12 object-contain bg-white rounded border border-line p-1"
                        />
                      )}
                      <div className="flex items-center gap-2">
                        <label className="px-2.5 py-1 rounded bg-brand text-white font-bold cursor-pointer">
                          رفع صورة التوقيع
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const reader = new FileReader();
                              reader.onload = () =>
                                typeof reader.result === 'string' &&
                                setForm((p) => ({ ...p, signatureDataUrl: reader.result as string }));
                              reader.readAsDataURL(file);
                            }}
                            className="hidden"
                          />
                        </label>
                        {form.signatureDataUrl && (
                          <button
                            type="button"
                            onClick={() => setForm({ ...form, signatureDataUrl: '' })}
                            className="text-red-600 font-semibold"
                          >
                            مسح
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-elevated border border-line space-y-2">
                      <div className="font-bold">صورة الختم الرسمي للمعمل (PNG)</div>
                      {form.stampDataUrl && (
                        <img
                          src={form.stampDataUrl}
                          alt="Official Stamp"
                          className="h-12 object-contain bg-white rounded border border-line p-1"
                        />
                      )}
                      <div className="flex items-center gap-2">
                        <label className="px-2.5 py-1 rounded bg-brand text-white font-bold cursor-pointer">
                          رفع صورة الختم
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const reader = new FileReader();
                              reader.onload = () =>
                                typeof reader.result === 'string' &&
                                setForm((p) => ({ ...p, stampDataUrl: reader.result as string }));
                              reader.readAsDataURL(file);
                            }}
                            className="hidden"
                          />
                        </label>
                        {form.stampDataUrl && (
                          <button
                            type="button"
                            onClick={() => setForm({ ...form, stampDataUrl: '' })}
                            className="text-red-600 font-semibold"
                          >
                            مسح
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Clinical Report & Invoice Layout Features */}
            {activeTab === 'layout' && (
              <div className="space-y-3 text-xs">
                <div className="space-y-2">
                  {[
                    {
                      key: 'showRangeGauge',
                      label: 'مقياس المدى المرجعي البصري (Visual Range Gauge SVG)',
                      desc: 'يُظهر شريط ألوان ذكي بمؤشر موقع النتيجة داخل الطبيعي أو المرتفع لتسهيل الفهم للمريض والطبيب',
                    },
                    {
                      key: 'showPreviousResult',
                      label: 'عمود مقارنة النتيجة السابقة (Previous Result Delta)',
                      desc: 'يعرض نتيجة المريض في زيارته السابقة تلقائياً مع سهم التحسن أو الارتفاع',
                    },
                    {
                      key: 'showAutoComments',
                      label: 'التفسير الإكلينيكي الذكي التلقائي (Clinical Auto-Notes)',
                      desc: 'ملاحظات طبية مساعدة تلقائية عند ارتفاع السكر التراكمي أو نقص فيتامين د أو اضطراب الغدة',
                    },
                    {
                      key: 'showSignature',
                      label: 'إظهار التوقيع الإلكتروني لمدير المعمل',
                      desc: 'يظهر فوق خانة اعتماد التقرير الطبي',
                    },
                    {
                      key: 'showStamp',
                      label: 'إظهار الختم الدائري الرسمي للمعمل (ISO 15189 Stamp)',
                      desc: 'ختم إلكتروني احترافي بلون هوية المعمل',
                    },
                    {
                      key: 'defaultLetterhead',
                      label: 'طباعة الترويسة والشعار الكامل افتراضياً',
                      desc: 'عطّل هذا الخيار إذا كنت تطبع على ورق معمل مطبوع مسبقاً (Pre-printed)',
                    },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="flex items-start justify-between gap-3 p-2.5 rounded-lg bg-elevated border border-line cursor-pointer"
                    >
                      <div>
                        <div className="font-bold">{item.label}</div>
                        <div className="text-[11px] text-muted">{item.desc}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean((form as any)[item.key])}
                        onChange={(e) => setForm({ ...form, [item.key]: e.target.checked })}
                        className="mt-1 w-4 h-4 accent-brand"
                      />
                    </label>
                  ))}
                </div>

                <label className="block space-y-1">
                  <span className="font-bold">تذييل التقرير الطبي (Report Footer)</span>
                  <input
                    value={form.reportFooterAr}
                    onChange={(e) => setForm({ ...form, reportFooterAr: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-elevated border border-line"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-bold">تذييل فاتورة / إيصال المريض (Invoice Footer)</span>
                  <input
                    value={form.invoiceFooterAr}
                    onChange={(e) => setForm({ ...form, invoiceFooterAr: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-elevated border border-line"
                  />
                </label>
              </div>
            )}

            {/* Tab 4: Professional WhatsApp Templates */}
            {activeTab === 'whatsapp' && (
              <div className="space-y-3 text-xs">
                <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-[11px] leading-relaxed">
                  <strong>المتغيرات المتاحة للتعبئة التلقائية:</strong>{' '}
                  <code className="font-mono">{'{{patientName}}'}</code>،{' '}
                  <code className="font-mono">{'{{labName}}'}</code>،{' '}
                  <code className="font-mono">{'{{visitNumber}}'}</code>،{' '}
                  <code className="font-mono">{'{{testsList}}'}</code>،{' '}
                  <code className="font-mono">{'{{netTotal}}'}</code>،{' '}
                  <code className="font-mono">{'{{paidAmount}}'}</code>،{' '}
                  <code className="font-mono">{'{{remainingDue}}'}</code>،{' '}
                  <code className="font-mono">{'{{portalCode}}'}</code>،{' '}
                  <code className="font-mono">{'{{doctorName}}'}</code>،{' '}
                  <code className="font-mono">{'{{qrToken}}'}</code>،{' '}
                  <code className="font-mono">{'{{reportUrl}}'}</code>
                </div>
                <label className="block space-y-1">
                  <span className="font-bold">قالب رسالة واتساب — فاتورة الحجز وتعليمات التحضير</span>
                  <textarea
                    rows={6}
                    value={form.whatsappInvoiceTemplate}
                    onChange={(e) => setForm({ ...form, whatsappInvoiceTemplate: e.target.value })}
                    className="w-full p-2.5 rounded-lg bg-elevated border border-line leading-relaxed"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-bold">قالب رسالة واتساب — تسليم التقرير الطبي المعتمد ورابط QR</span>
                  <textarea
                    rows={6}
                    value={form.whatsappResultTemplate}
                    onChange={(e) => setForm({ ...form, whatsappResultTemplate: e.target.value })}
                    className="w-full p-2.5 rounded-lg bg-elevated border border-line leading-relaxed"
                  />
                </label>
              </div>
            )}
          </div>
        </div>

        {/* Left Column: Real-Time Live Document Preview */}
        <div className="xl:col-span-7 bg-surface border border-line rounded-xl p-4 shadow-sm flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
            <div className="flex items-center gap-1.5 bg-elevated p-1 rounded-lg border border-line text-xs font-bold">
              <button
                type="button"
                onClick={() => setPreviewMode('report')}
                className={`px-3 py-1.5 rounded-md transition ${
                  previewMode === 'report' ? 'bg-brand text-white' : 'text-muted hover:text-ink'
                }`}
              >
                معاينة التقرير الطبي 100% حقيقي
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('invoice')}
                className={`px-3 py-1.5 rounded-md transition ${
                  previewMode === 'invoice' ? 'bg-brand text-white' : 'text-muted hover:text-ink'
                }`}
              >
                معاينة الفاتورة الرسمية
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={selectedVisitId}
                onChange={(e) => setSelectedVisitId(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-elevated border border-line"
              >
                {visits.slice(0, 15).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.visitNumber} — {v.patient?.fullNameAr}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-elevated border border-line cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={previewLetterhead}
                  onChange={(e) => setPreviewLetterhead(e.target.checked)}
                  className="accent-brand"
                />
                بالترويسة
              </label>
              {previewUrl && (
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-elevated border border-line font-bold text-brand hover:border-brand"
                >
                  فتح وطباعة ↗
                </a>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-[680px] rounded-xl overflow-hidden border border-line bg-white">
            {previewUrl ? (
              <iframe
                key={previewUrl}
                src={previewUrl}
                title="Live Clinical Document Preview"
                className="w-full h-[680px] border-0 bg-white"
              />
            ) : (
              <div className="h-[680px] flex items-center justify-center text-sm text-muted">
                سجّل زيارة واحدة على الأقل لمعاينة التقرير الطبي والفاتورة الحية هنا
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
