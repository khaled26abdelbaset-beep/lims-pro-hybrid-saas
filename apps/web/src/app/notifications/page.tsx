'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { useLims } from '@/context/LimsContext';
import { apiRequest } from '@/lib/api';

export default function NotificationsPage() {
  const { liveVersion } = useLims();
  const [logs, setLogs] = useState<any[]>([]);
  const [visits, setVisits] = useState<any[]>([]);
  const [waLink, setWaLink] = useState('');

  async function load() {
    const [n, v] = await Promise.all([
      apiRequest('/api/v1/notifications'),
      apiRequest('/api/v1/visits'),
    ]);
    setLogs(n);
    setVisits(v);
  }

  useEffect(() => {
    load().catch(() => {});
  }, [liveVersion]);

  async function sendWhatsApp(visitId: string) {
    const res = await apiRequest(`/api/v1/notifications/send-result/${visitId}`, {
      method: 'POST',
      body: { channel: 'WHATSAPP' },
    });
    setWaLink(res.whatsappDeepLink);
    load();
  }

  return (
    <AppShell title="مركز التسليم الإلكتروني للنتائج (WhatsApp / SMS / Patient Portal)">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-sm">إرسال نتيجة زيارة فوراً عبر واتساب</h2>
          {waLink && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 text-xs space-y-1">
              <div className="font-bold text-emerald-700 dark:text-emerald-300">✓ تم تسجيل الإرسال وتوليد رابط واتساب المباشر</div>
              <a href={waLink} target="_blank" rel="noreferrer" className="text-brand font-bold underline">فتح رسالة واتساب الجاهزة الآن ↗</a>
            </div>
          )}
          <div className="divide-y divide-line text-xs max-h-96 overflow-y-auto">
            {visits.slice(0, 15).map((v) => (
              <div key={v.id} className="py-2.5 flex justify-between items-center gap-2">
                <div>
                  <div className="font-bold">{v.patient?.fullNameAr}</div>
                  <div className="text-muted font-mono">{v.visitNumber} • {v.patient?.phone}</div>
                </div>
                <button onClick={() => sendWhatsApp(v.id)} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold shrink-0">
                  إرسال واتساب
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-sm">سجل تسليم الإشعارات والرسائل ({logs.length})</h2>
          <div className="divide-y divide-line text-xs max-h-[480px] overflow-y-auto">
            {logs.map((l) => (
              <div key={l.id} className="py-2.5 space-y-1">
                <div className="flex justify-between font-bold">
                  <span className="text-brand">[{l.channel}] {l.recipient}</span>
                  <span className="text-emerald-600">{l.status}</span>
                </div>
                <p className="text-muted">{l.messageBody}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
