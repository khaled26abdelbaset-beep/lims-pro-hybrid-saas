'use client';

import React, { useEffect, useState } from 'react';
import { apiRequest, API_BASE_URL } from '@/lib/api';
import { SvgIcon, SpecimenTubeSvg } from './SvgIcons';

export function ReceptionModule({ onRefreshDashboard }: { onRefreshDashboard: () => void }) {
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [latencyMs, setLatencyMs] = useState<number>(0);
  const [packages, setPackages] = useState<any[]>([]);
  const [patients, setPatients] = useState<any[]>([]);
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<any>(null);
  const [showNewPatient, setShowNewPatient] = useState(false);
  const [newPatient, setNewPatient] = useState({
    fullNameAr: '',
    fullNameEn: '',
    phone: '',
    nationalId: '',
    gender: 'MALE' as 'MALE' | 'FEMALE',
    dateOfBirth: '1992-01-15',
  });
  const [selectedTests, setSelectedTests] = useState<any[]>([]);
  const [selectedPkgIds, setSelectedPkgIds] = useState<string[]>([]);
  const [physiologicalState, setPhysiologicalState] = useState('NORMAL');
  const [priority, setPriority] = useState<'ROUTINE' | 'STAT'>('ROUTINE');
  const [discountAmount, setDiscountAmount] = useState(0);
  const [paidAmount, setPaidAmount] = useState<number | null>(null);
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [contracts, setContracts] = useState<any[]>([]);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [contractId, setContractId] = useState('');
  const [referringDoctorId, setReferringDoctorId] = useState('');
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<any>(null);

  useEffect(() => {
    apiRequest('/api/v1/catalog/packages').then(setPackages).catch(() => {});
    apiRequest('/api/v1/patients').then(setPatients).catch(() => {});
    apiRequest('/api/v1/contracts').then(setContracts).catch(() => {});
    apiRequest('/api/v1/doctors').then(setDoctors).catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      apiRequest(`/api/v1/catalog/search?q=${encodeURIComponent(query)}`)
        .then((res) => {
          setSearchResults(res.items ?? []);
          setLatencyMs(res.latencyMs ?? 0);
        })
        .catch(() => {});
    }, 60);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const timer = setTimeout(() => {
      apiRequest(`/api/v1/patients?q=${encodeURIComponent(patientSearch)}`)
        .then(setPatients)
        .catch(() => {});
    }, 120);
    return () => clearTimeout(timer);
  }, [patientSearch]);

  const activeContract = contracts.find((c) => c.id === contractId);
  const subtotal = selectedTests.reduce((acc, t) => acc + t.basePrice, 0);
  const contractDisc = activeContract ? Math.round((subtotal * activeContract.discountPct) / 100) : 0;
  const netTotal = Math.max(0, subtotal - discountAmount - contractDisc);
  const patientDue = activeContract ? Math.round((netTotal * activeContract.patientCopayPct) / 100) : netTotal;
  const effectivePaid = paidAmount === null ? patientDue : paidAmount;

  // Live preview of Smart Tube Consolidation
  const uniqueTubes = Array.from(
    new Map(selectedTests.map((t) => [`${t.sampleType}::${t.tubeColor}`, { sampleType: t.sampleType, tubeColor: t.tubeColor, codes: [] as string[] }])).values(),
  );
  for (const t of selectedTests) {
    const found = uniqueTubes.find((u) => u.sampleType === t.sampleType && u.tubeColor === t.tubeColor);
    if (found) found.codes.push(t.code);
  }

  async function handleCreatePatient(e: React.FormEvent) {
    e.preventDefault();
    const created = await apiRequest('/api/v1/patients', { method: 'POST', body: newPatient });
    setSelectedPatient(created);
    setShowNewPatient(false);
    setPatients((prev) => [created, ...prev]);
  }

  async function handleSaveVisit() {
    if (!selectedPatient || (selectedTests.length === 0 && selectedPkgIds.length === 0)) return;
    setSaving(true);
    try {
      const res = await apiRequest('/api/v1/visits', {
        method: 'POST',
        body: {
          patientId: selectedPatient.id,
          contractId: contractId || undefined,
          referringDoctorId: referringDoctorId || undefined,
          physiologicalState,
          priority,
          testIds: selectedTests.map((t) => t.id),
          packageIds: selectedPkgIds,
          discountAmount,
          paidAmount: effectivePaid,
          paymentMethod,
        },
      });
      setReceipt(res);
      setSelectedTests([]);
      setSelectedPkgIds([]);
      setDiscountAmount(0);
      setPaidAmount(null);
      onRefreshDashboard();
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        e.preventDefault();
        handleSaveVisit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Right Column: Instant Bilingual Test & Abbreviations Search */}
      <div className="lg:col-span-7 space-y-4">
        <div className="bg-surface border border-line rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-base font-bold flex items-center gap-2">
              <SvgIcon name="search" className="text-brand" />
              البحث الفوري في قاعدة التحاليل والاختصارات (عربي / إنجليزي)
            </h2>
            <span className="text-xs px-2.5 py-1 rounded-full bg-brand-soft text-brand font-semibold tabular-nums">
              {latencyMs} ms • {searchResults.length} تحليل
            </span>
          </div>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="اكتب اسم التحليل بالعربي أو الإنجليزي أو الاختصار: CBC، صورة دم، تراكمي، SGPT، جرثومة المعدة، فيتامين د..."
            className="w-full px-3.5 py-2.5 rounded-lg bg-elevated border border-line text-sm focus:outline-none focus:ring-2 focus:ring-brand"
          />

          {/* Quick Ready-Made Packages Strip */}
          {packages.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {packages.map((pkg) => (
                <button
                  key={pkg.id}
                  type="button"
                  onClick={() => {
                    const pkgTests = pkg.items.map((it: any) => it.test);
                    setSelectedTests((prev) => {
                      const existingIds = new Set(prev.map((x) => x.id));
                      return [...prev, ...pkgTests.filter((t: any) => !existingIds.has(t.id))];
                    });
                    setSelectedPkgIds((prev) => (prev.includes(pkg.id) ? prev : [...prev, pkg.id]));
                  }}
                  className="text-xs px-3 py-1.5 rounded-lg border border-line bg-elevated hover:border-brand transition flex items-center gap-1.5"
                >
                  <span className="font-semibold text-brand">{pkg.nameAr}</span>
                  <span className="text-muted tabular-nums">({pkg.packagePrice} ج.م)</span>
                </button>
              ))}
            </div>
          )}

          {/* Search Results List */}
          <div className="mt-3 max-h-[420px] overflow-y-auto divide-y divide-line">
            {searchResults.slice(0, 30).map((t) => {
              const added = selectedTests.some((x) => x.id === t.id);
              return (
                <div
                  key={t.id}
                  onClick={() =>
                    setSelectedTests((prev) => (added ? prev.filter((x) => x.id !== t.id) : [...prev, t]))
                  }
                  className={`py-2.5 px-2.5 flex items-center justify-between gap-3 cursor-pointer rounded-lg transition ${
                    added ? 'bg-brand-soft/40' : 'hover:bg-elevated'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <SpecimenTubeSvg tubeColor={t.tubeColor} size={22} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded bg-elevated border border-line">
                          {t.code}
                        </span>
                        <span className="font-semibold text-sm truncate">{t.nameAr}</span>
                        <span className="text-xs text-muted truncate">— {t.nameEn}</span>
                        {t.disambiguationTag && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                            {t.disambiguationTag}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted mt-0.5 flex flex-wrap gap-2">
                        <span>{t.department?.nameAr}</span>
                        <span>• النوع: {t.testType}</span>
                        <span>• التسليم: {Math.round(t.tatMinutes / 60)} س</span>
                        {t.prepInstructionsAr && <span className="text-amber-600 dark:text-amber-400">• {t.prepInstructionsAr}</span>}
                      </div>
                    </div>
                  </div>
                  <div className="text-left shrink-0 flex items-center gap-3">
                    <span className="font-bold text-sm tabular-nums">{t.basePrice} ج.م</span>
                    <span
                      className={`text-xs px-2.5 py-1 rounded-md font-semibold ${
                        added ? 'bg-brand text-white' : 'bg-elevated border border-line text-ink'
                      }`}
                    >
                      {added ? 'مضاف ✓' : '+ إضافة'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Left Column: Patient Selection, Smart Tubes & Checkout */}
      <div className="lg:col-span-5 space-y-4">
        <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <SvgIcon name="reception" className="text-brand" />
              بيانات المريض والزيارة
            </h3>
            <button
              type="button"
              onClick={() => setShowNewPatient((v) => !v)}
              className="text-xs font-semibold text-brand hover:underline"
            >
              {showNewPatient ? 'إغلاق النموذج' : '+ مريض جديد'}
            </button>
          </div>

          {showNewPatient ? (
            <form onSubmit={handleCreatePatient} className="space-y-2.5 bg-elevated p-3 rounded-lg border border-line">
              <input
                required
                placeholder="الاسم الرباعي بالعربي *"
                value={newPatient.fullNameAr}
                onChange={(e) => setNewPatient({ ...newPatient, fullNameAr: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg bg-surface border border-line"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  type="tel"
                  pattern="[0-9+\-\s]{10,16}"
                  title="أدخل رقم موبايل صحيح (مثل 01012345678) لإرسال الفاتورة والنتائج عبر واتساب"
                  placeholder="رقم الموبايل / واتساب * (إلزامي)"
                  value={newPatient.phone}
                  onChange={(e) => setNewPatient({ ...newPatient, phone: e.target.value })}
                  className="px-3 py-2 text-sm rounded-lg bg-surface border border-brand/50 font-mono"
                />
                <input
                  type="date"
                  required
                  value={newPatient.dateOfBirth}
                  onChange={(e) => setNewPatient({ ...newPatient, dateOfBirth: e.target.value })}
                  className="px-3 py-2 text-sm rounded-lg bg-surface border border-line"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newPatient.gender}
                  onChange={(e) => setNewPatient({ ...newPatient, gender: e.target.value as 'MALE' | 'FEMALE' })}
                  className="px-3 py-2 text-sm rounded-lg bg-surface border border-line"
                >
                  <option value="MALE">ذكر (Male)</option>
                  <option value="FEMALE">أنثى (Female)</option>
                </select>
                <input
                  placeholder="الرقم القومي (اختياري)"
                  value={newPatient.nationalId}
                  onChange={(e) => setNewPatient({ ...newPatient, nationalId: e.target.value })}
                  className="px-3 py-2 text-sm rounded-lg bg-surface border border-line"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-brand text-white text-sm font-semibold hover:bg-brand-hover"
              >
                حفظ ملف المريض وتحديده
              </button>
            </form>
          ) : (
            <div className="space-y-2">
              <input
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
                placeholder="ابحث عن مريض بالاسم أو الهاتف أو MRN..."
                className="w-full px-3 py-2 text-sm rounded-lg bg-elevated border border-line"
              />
              <div className="max-h-32 overflow-y-auto space-y-1">
                {patients.slice(0, 6).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPatient(p)}
                    className={`w-full text-right px-3 py-1.5 rounded-lg text-xs flex justify-between items-center border transition ${
                      selectedPatient?.id === p.id
                        ? 'border-brand bg-brand-soft/40 font-bold'
                        : 'border-transparent hover:bg-elevated'
                    }`}
                  >
                    <span>
                      {p.fullNameAr} <span className="text-muted">({p.age?.labelAr})</span>
                    </span>
                    <span className="font-mono text-muted">{p.phone}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Clinical Visit Context */}
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-line">
            <select
              value={physiologicalState}
              onChange={(e) => setPhysiologicalState(e.target.value)}
              className="px-2.5 py-2 text-xs rounded-lg bg-elevated border border-line"
            >
              <option value="NORMAL">الحالة: طبيعي</option>
              <option value="FASTING">صائم (Fasting)</option>
              <option value="PREGNANT_T1">حمل — الثلث الأول</option>
              <option value="PREGNANT_T2">حمل — الثلث الثاني</option>
              <option value="PREGNANT_T3">حمل — الثلث الثالث</option>
              <option value="FOLLICULAR">دورة — Follicular</option>
              <option value="LUTEAL">دورة — Luteal</option>
            </select>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as 'ROUTINE' | 'STAT')}
              className="px-2.5 py-2 text-xs rounded-lg bg-elevated border border-line"
            >
              <option value="ROUTINE">الأولوية: عادي (Routine)</option>
              <option value="STAT">مستعجل جداً (STAT)</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={contractId}
              onChange={(e) => setContractId(e.target.value)}
              className="px-2.5 py-2 text-xs rounded-lg bg-elevated border border-line"
            >
              <option value="">نقدي (Walk-in)</option>
              {contracts.map((c) => (
                <option key={c.id} value={c.id}>
                  تعاقد: {c.nameAr} (تحمل {c.patientCopayPct}%)
                </option>
              ))}
            </select>
            <select
              value={referringDoctorId}
              onChange={(e) => setReferringDoctorId(e.target.value)}
              className="px-2.5 py-2 text-xs rounded-lg bg-elevated border border-line"
            >
              <option value="">الطبيب المحوّل (اختياري)</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nameAr} — {d.specialtyAr}
                </option>
              ))}
            </select>
          </div>

          {/* Smart Tube Consolidation Live Preview */}
          {selectedTests.length > 0 && (
            <div className="p-3 rounded-lg bg-elevated border border-line space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>تجميع الأنابيب الذكي (Smart Tube Consolidation)</span>
                <span className="text-brand">
                  {selectedTests.length} تحليل ← {uniqueTubes.length} أنبوبة فقط
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {uniqueTubes.map((u, idx) => (
                  <div key={idx} className="flex items-center gap-1.5 px-2 py-1 rounded bg-surface border border-line text-xs">
                    <SpecimenTubeSvg tubeColor={u.tubeColor} size={16} />
                    <span className="font-mono font-semibold">{u.codes.join(', ')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Billing & Payment Summary */}
          <div className="pt-2 border-t border-line space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted">الإجمالي الفرعي</span>
              <span className="font-bold tabular-nums">{subtotal} ج.م</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs text-muted">
                الخصم (ج.م)
                <input
                  type="number"
                  min={0}
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(Number(e.target.value) || 0)}
                  className="mt-1 w-full px-2.5 py-1.5 rounded bg-elevated border border-line text-ink tabular-nums"
                />
              </label>
              <label className="text-xs text-muted">
                المدفوع (ج.م)
                <input
                  type="number"
                  min={0}
                  value={effectivePaid}
                  onChange={(e) => setPaidAmount(Number(e.target.value) || 0)}
                  className="mt-1 w-full px-2.5 py-1.5 rounded bg-elevated border border-line text-ink tabular-nums"
                />
              </label>
              <label className="text-xs text-muted">
                وسيلة الدفع
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="mt-1 w-full px-2 py-1.5 rounded bg-elevated border border-line text-ink"
                >
                  <option value="CASH">كاش</option>
                  <option value="CARD">فيزا</option>
                  <option value="INSTAPAY">إنستاباي</option>
                  <option value="EWALLET">محفظة</option>
                </select>
              </label>
            </div>
            <div className="flex justify-between text-base font-extrabold pt-1">
              <span>الصافي المطلوب</span>
              <span className="text-brand tabular-nums">{netTotal} ج.م</span>
            </div>
            <button
              type="button"
              disabled={saving || !selectedPatient || selectedTests.length === 0}
              onClick={handleSaveVisit}
              className="w-full py-2.5 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 transition"
            >
              <SvgIcon name="printer" size={16} />
              {saving ? 'جارٍ التسجيل...' : 'تسجيل الزيارة وطباعة الباركود والإيصال (F9)'}
            </button>
          </div>

          {receipt && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs space-y-2">
              <div className="font-bold text-emerald-700 dark:text-emerald-300 text-sm">
                ✓ تم تسجيل الفاتورة والزيارة بنجاح: {receipt.visit.visitNumber}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <span>كود بوابة المريض: <strong className="font-mono">{receipt.visit.portalAccessCode}</strong></span>
                <span>الأنابيب المطبوعة: <strong>{receipt.smartTubeConsolidation.consolidatedTubesCount}</strong> (وفّرنا {receipt.smartTubeConsolidation.tubesSaved})</span>
              </div>
              {receipt.requiresManagerApproval && (
                <div className="text-amber-700 dark:text-amber-300 font-semibold">
                  ⚡ تم إرسال طلب موافقة الخصم الاستثنائي فوراً لتطبيق موبايل مدير المعمل!
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={`${API_BASE_URL}/api/v1/reports/visit/${receipt.visit.id}/invoice-html`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-brand text-white font-bold flex items-center gap-1"
                >
                  <SvgIcon name="printer" size={13} /> طباعة الفاتورة الرسمية
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await apiRequest(`/api/v1/notifications/send-invoice/${receipt.visit.id}`, {
                      method: 'POST',
                      body: { channel: 'WHATSAPP' },
                    });
                    if (res?.whatsappDeepLink) window.open(res.whatsappDeepLink, '_blank', 'noopener,noreferrer');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1"
                >
                  إرسال الفاتورة واتساب ↗
                </button>
                <a
                  href={`${API_BASE_URL}/api/v1/reports/visit/${receipt.visit.id}/html`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-surface border border-line font-semibold"
                >
                  معاينة التقرير الطبي
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
