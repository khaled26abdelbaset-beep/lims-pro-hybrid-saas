'use client';

import React, { useState } from 'react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export default function PatientPortalPage() {
  const [tab, setTab] = useState<'login' | 'qr'>('login');
  const [phone, setPhone] = useState('01012345678');
  const [accessCode, setAccessCode] = useState('482910');
  const [qrToken, setQrToken] = useState('QR-ALNOOR-261226-0001');
  const [portalData, setPortalData] = useState<any>(null);
  const [qrResult, setQrResult] = useState<any>(null);
  const [error, setError] = useState('');

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch(`${API_BASE}/api/v1/portal/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, accessCode }),
      });
      if (!res.ok) throw new Error('بيانات الدخول غير مطابقة');
      setPortalData(await res.json());
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleVerifyQr(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch(`${API_BASE}/api/v1/portal/verify/${encodeURIComponent(qrToken)}`);
      if (!res.ok) throw new Error('رمز التحقق غير صحيح أو غير موجود');
      setQrResult(await res.json());
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <main className="max-w-2xl mx-auto p-4 md:p-8 space-y-6">
      <header className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex items-center justify-between">
        <div>
          <h1 className="text-lg font-extrabold text-teal-800">بوابة نتائج المرضى السحابية</h1>
          <p className="text-xs text-slate-500 mt-0.5">تحميل النتائج المعتمدة + التحقق الفوري من أصالة التقارير بـ QR Code</p>
        </div>
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#0F766E" strokeWidth="1.8">
          <rect x="3" y="3" width="6" height="6" />
          <rect x="15" y="3" width="6" height="6" />
          <rect x="3" y="15" width="6" height="6" />
          <path d="M15 15h2v2h-2zM19 19h2v2h-2zM15 19h2v2h-2zM19 15h2v2h-2z" />
        </svg>
      </header>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('login')}
          className={`flex-1 py-2.5 rounded-xl text-sm font-bold border ${
            tab === 'login' ? 'bg-teal-700 text-white border-teal-700' : 'bg-white border-slate-200 text-slate-600'
          }`}
        >
          نتائجي (بالهاتف وكود الزيارة)
        </button>
        <button
          type="button"
          onClick={() => setTab('qr')}
          className={`flex-1 py-2.5 rounded-xl text-sm font-bold border ${
            tab === 'qr' ? 'bg-teal-700 text-white border-teal-700' : 'bg-white border-slate-200 text-slate-600'
          }`}
        >
          التحقق من أصالة تقرير (QR)
        </button>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 text-red-700 border border-red-200 text-xs font-semibold">{error}</div>}

      {tab === 'login' ? (
        <div className="space-y-4">
          <form onSubmit={handleLogin} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs font-bold text-slate-700">
                رقم الهاتف المسجّل
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm font-mono"
                />
              </label>
              <label className="text-xs font-bold text-slate-700">
                كود الزيارة السري (من الإيصال)
                <input
                  value={accessCode}
                  onChange={(e) => setAccessCode(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm font-mono"
                />
              </label>
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm">
              عرض نتائجي والأرشيف
            </button>
          </form>

          {portalData && (
            <div className="space-y-3">
              <div className="bg-teal-50 border border-teal-200 rounded-xl p-4 text-sm">
                <div className="font-extrabold text-teal-900">{portalData.patient.fullNameAr}</div>
                <div className="text-xs text-teal-700">{portalData.lab.nameAr} • ملف رقم {portalData.patient.mrn}</div>
              </div>
              {portalData.visits.map((v: any) => (
                <div key={v.id} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-mono font-bold text-teal-700">{v.visitNumber}</span>
                    <span className="text-slate-500">{new Date(v.createdAt).toLocaleDateString('ar-EG')}</span>
                  </div>
                  {!v.isFinancialUnlocked ? (
                    <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                      نتيجتك جاهزة ومعتمدة! يرجى استكمال سداد المتبقي ({v.remainingDue} ج.م) بالفرع لفتح التحميل.
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2">
                        {v.orders.map((o: any) => (
                          <div key={o.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                            <div className="font-bold text-slate-900">{o.testNameAr} ({o.testCode})</div>
                            {o.resultValues.map((rv: any) => (
                              <div key={rv.id} className="flex justify-between tabular-nums">
                                <span className="text-slate-600">{rv.parameter?.nameEn}</span>
                                <span className={rv.flag !== 'NORMAL' ? 'font-bold text-orange-600' : 'font-bold text-slate-900'}>
                                  {rv.rawValue} {rv.unitSnapshot ?? ''} ({rv.flag})
                                </span>
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                      <a
                        href={`${API_BASE}/api/v1/reports/visit/${v.id}/html?letterhead=true`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-bold"
                      >
                        طباعة / تحميل التقرير المعتمد PDF ↗
                      </a>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <form onSubmit={handleVerifyQr} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <label className="block text-xs font-bold text-slate-700">
              رمز التحقق المطبوع على التقرير (QR Token)
              <input
                value={qrToken}
                onChange={(e) => setQrToken(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm font-mono"
              />
            </label>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm">
              تحقق من أصالة التقرير الآن
            </button>
          </form>

          {qrResult && (
            <div className="bg-white border-2 border-emerald-500 rounded-2xl p-5 shadow-sm space-y-2 text-xs">
              <div className="text-emerald-700 font-extrabold text-sm">✓ شهادة أصالة تقرير طبي موثّق — أصلي 100%</div>
              <div>المعمل: <strong>{qrResult.lab?.nameAr}</strong></div>
              <div>المريض: <strong>{qrResult.patientNameAr}</strong> • رقم الزيارة: <code className="font-mono">{qrResult.visitNumber}</code></div>
              <div>إصدار التقرير: v{qrResult.releaseVersion} • رمز QR: <code className="font-mono">{qrResult.verificationToken}</code></div>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
