'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { useLims } from '@/context/LimsContext';
import { apiRequest } from '@/lib/api';

export default function InventoryPage() {
  const { liveVersion } = useLims();
  const [items, setItems] = useState<any[]>([]);
  const [txs, setTxs] = useState<any[]>([]);

  async function load() {
    const [i, t] = await Promise.all([
      apiRequest('/api/v1/inventory'),
      apiRequest('/api/v1/inventory/transactions'),
    ]);
    setItems(i);
    setTxs(t);
  }

  useEffect(() => {
    load().catch(() => {});
  }, [liveVersion]);

  async function restock(id: string, qty: number) {
    await apiRequest(`/api/v1/inventory/items/${id}/adjust`, {
      method: 'POST',
      body: { qtyDelta: qty, txType: 'STOCK_IN', notes: 'توريد مخزني سريع' },
    });
    load();
  }

  return (
    <AppShell title="المخازن والكيماويات والخصم التلقائي للمحاليل (Reagents BOM & Lot/Expiry)">
      <div className="space-y-5">
        <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-sm">أرصدة الكيتس والمحاليل والمستهلكات (FEFO + تنبيهات الصلاحية والحد الأدنى)</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-elevated border-b border-line">
                <tr>
                  <th className="p-2.5">الكود</th>
                  <th className="p-2.5">الصنف والمورد</th>
                  <th className="p-2.5">رقم التشغيلة / الصلاحية</th>
                  <th className="p-2.5">الرصيد الحالي</th>
                  <th className="p-2.5">تكلفة الوحدة</th>
                  <th className="p-2.5">مرتبط بتحليل (Auto BOM)</th>
                  <th className="p-2.5">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line tabular-nums">
                {items.map((it) => (
                  <tr key={it.id} className={it.isLowStock ? 'bg-red-50/60 dark:bg-red-950/20' : ''}>
                    <td className="p-2.5 font-mono font-bold">{it.sku}</td>
                    <td className="p-2.5">
                      <div className="font-bold">{it.nameAr}</div>
                      <div className="text-[11px] text-muted">{it.supplierName}</div>
                    </td>
                    <td className="p-2.5">
                      <span className="font-mono">{it.lotNumber ?? '—'}</span>
                      {it.expiryDate && (
                        <div className={`text-[11px] ${it.isExpiringSoon ? 'text-red-600 font-bold' : 'text-muted'}`}>
                          انتهاء: {new Date(it.expiryDate).toLocaleDateString('ar-EG')} {it.isExpiringSoon ? '⚠️ قريب الانتهاء' : ''}
                        </div>
                      )}
                    </td>
                    <td className="p-2.5 font-extrabold">
                      <span className={it.isLowStock ? 'text-red-600' : 'text-emerald-600'}>
                        {it.stockQty} {it.unit}
                      </span>
                      <div className="text-[11px] text-muted">حد الطلب: {it.reorderLevel}</div>
                    </td>
                    <td className="p-2.5 font-bold">{it.unitCost} ج.م</td>
                    <td className="p-2.5">
                      {it.boms?.length > 0
                        ? it.boms.map((b: any) => (
                            <span key={b.id} className="px-2 py-0.5 rounded bg-brand-soft text-brand font-bold">
                              {b.test.code} (-{b.qtyPerTest})
                            </span>
                          ))
                        : '—'}
                    </td>
                    <td className="p-2.5">
                      <button onClick={() => restock(it.id, 100)} className="px-2.5 py-1 rounded bg-brand text-white font-bold">
                        +100 توريد
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-surface border border-line rounded-xl p-4 shadow-sm space-y-2">
          <h3 className="font-bold text-sm">آخر حركات الصرف والخصم التلقائي المرتبط بالتحاليل ({txs.length})</h3>
          <div className="divide-y divide-line text-xs max-h-56 overflow-y-auto">
            {txs.map((tx) => (
              <div key={tx.id} className="py-2 flex justify-between items-center">
                <div>
                  <span className="font-bold">{tx.inventoryItem?.nameAr}</span> — <span className="text-muted">{tx.notes ?? tx.txType}</span>
                </div>
                <span className={`font-bold tabular-nums ${tx.qtyDelta < 0 ? 'text-orange-600' : 'text-emerald-600'}`}>
                  {tx.qtyDelta > 0 ? `+${tx.qtyDelta}` : tx.qtyDelta} {tx.inventoryItem?.unit}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
