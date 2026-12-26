'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLims } from '@/context/LimsContext';
import { LogoMarkSvg } from '@/components/SvgIcons';

export default function LoginPage() {
  const { login } = useLims();
  const router = useRouter();
  const [username, setUsername] = useState('owner');
  const [password, setPassword] = useState('Admin@123');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(username, password);
      router.replace('/');
    } catch (err: any) {
      setError(err.message || 'فشل تسجيل الدخول');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-canvas">
      <form onSubmit={onSubmit} className="w-full max-w-md bg-surface border border-line rounded-2xl p-7 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <LogoMarkSvg size={42} className="text-brand" />
          <div>
            <h1 className="text-lg font-extrabold">منظومة LIMS Pro الهجينة</h1>
            <p className="text-xs text-muted">ISO 15189 Clinical Lab OS • متزامن مع تطبيق الموبايل الإداري</p>
          </div>
        </div>
        {error && <div className="p-2.5 rounded-lg bg-red-50 text-red-700 text-xs">{error}</div>}
        <div className="space-y-3">
          <label className="block text-xs font-semibold">
            اسم المستخدم
            <input value={username} onChange={(e) => setUsername(e.target.value)} className="mt-1 w-full px-3.5 py-2.5 rounded-lg bg-elevated border border-line text-sm" />
          </label>
          <label className="block text-xs font-semibold">
            كلمة المرور
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full px-3.5 py-2.5 rounded-lg bg-elevated border border-line text-sm" />
          </label>
        </div>
        <button disabled={busy} type="submit" className="w-full py-2.5 rounded-lg bg-brand hover:bg-brand-hover text-white font-bold text-sm">
          {busy ? 'جارٍ الدخول...' : 'تسجيل الدخول للمنظومة'}
        </button>
        <div className="text-[11px] text-muted bg-elevated p-3 rounded-lg border border-line space-y-1">
          <div className="font-bold text-ink">حسابات التجربة الجاهزة (كلمة المرور: Admin@123):</div>
          <div><code>owner</code> • <code>superadmin</code> • <code>consultant</code> • <code>chemist</code> • <code>phleb</code> • <code>reception</code> • <code>accountant</code></div>
        </div>
      </form>
    </div>
  );
}
