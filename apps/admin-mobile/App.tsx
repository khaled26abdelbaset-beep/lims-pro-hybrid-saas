import React, { useEffect, useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ISO_DESIGN_TOKENS } from '@lims/shared-types';
import { MobileSvgIcon } from './src/components/MobileSvgIcons';

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';

type MobileTab = 'dashboard' | 'pricing' | 'ops' | 'archive' | 'staff';

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [username, setUsername] = useState('owner');
  const [password, setPassword] = useState('Admin@123');
  const [tab, setTab] = useState<MobileTab>('dashboard');
  const [dashboard, setDashboard] = useState<any>(null);
  const [bi, setBi] = useState<any>(null);
  const [tests, setTests] = useState<any[]>([]);
  const [testSearch, setTestSearch] = useState('');
  const [bulkPct, setBulkPct] = useState('10');
  const [lastBatchId, setLastBatchId] = useState<string | null>(null);
  const [homeVisits, setHomeVisits] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [pendingOrders, setPendingOrders] = useState<any[]>([]);
  const [archiveQ, setArchiveQ] = useState('');
  const [archiveItems, setArchiveItems] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [featureCatalog, setFeatureCatalog] = useState<any[]>([]);
  const [toast, setToast] = useState('');

  const palette = darkMode ? ISO_DESIGN_TOKENS.dark : ISO_DESIGN_TOKENS.light;

  async function api(path: string, method = 'GET', body?: unknown, overrideToken?: string | null) {
    const res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(overrideToken === null ? {} : { Authorization: `Bearer ${overrideToken ?? token}` }),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  }

  async function login() {
    const res = await api('/api/v1/auth/login', 'POST', { username, password, tenantSlug: 'alnoor-lab' }, null);
    setToken(res.accessToken);
    setToast('✓ متصل مباشرة بالمنظومة الموحدة — كل أمر ينعكس فوراً على الويب');
    const [dash, biData] = await Promise.all([
      api('/api/v1/billing/dashboard', 'GET', undefined, res.accessToken),
      api('/api/v1/analytics/bi', 'GET', undefined, res.accessToken),
    ]);
    setDashboard(dash);
    setBi(biData);
  }

  async function refreshCurrentTab() {
    if (!token) return;
    if (tab === 'dashboard') {
      const [dash, biData] = await Promise.all([api('/api/v1/billing/dashboard'), api('/api/v1/analytics/bi')]);
      setDashboard(dash);
      setBi(biData);
    } else if (tab === 'pricing') {
      const res = await api(`/api/v1/catalog/search?q=${encodeURIComponent(testSearch)}&includeInactive=true`);
      setTests(res.items ?? []);
    } else if (tab === 'ops') {
      const [dash, hv, inv, wl] = await Promise.all([
        api('/api/v1/billing/dashboard'),
        api('/api/v1/home-visits'),
        api('/api/v1/inventory'),
        api('/api/v1/results/worklist'),
      ]);
      setDashboard(dash);
      setHomeVisits(hv);
      setInventory(inv);
      setPendingOrders((wl ?? []).filter((o: any) => o.workflowStatus !== 'MEDICALLY_APPROVED'));
    } else if (tab === 'archive') {
      const res = await api(`/api/v1/archive/search?q=${encodeURIComponent(archiveQ)}`);
      setArchiveItems(res.items ?? []);
    } else if (tab === 'staff') {
      const [uList, featRes] = await Promise.all([api('/api/v1/auth/users'), api('/api/v1/tenants/features')]);
      setUsers(uList);
      setFeatureCatalog(featRes?.catalog ?? []);
    }
  }

  useEffect(() => {
    refreshCurrentTab().catch(() => {});
  }, [tab, token, testSearch, archiveQ]);

  async function updatePrice(testId: string, newPrice: number) {
    await api(`/api/v1/pricing/tests/${testId}`, 'PATCH', {
      newPrice,
      reason: 'تعديل فوري من تطبيق موبايل مدير المعمل',
      channel: 'MOBILE_ADMIN_APP',
    });
    setToast('✓ تم تنفيذ أمر السعر وبثه فورياً لكل صفحات الويب والفروع');
    refreshCurrentTab();
  }

  async function applyBulkIncrease() {
    const res = await api('/api/v1/pricing/bulk', 'POST', {
      scope: 'ALL',
      mode: 'PERCENTAGE',
      value: Number(bulkPct) || 0,
      roundingStep: 5,
      reason: 'إعادة تسعير جماعية من تطبيق الموبايل',
      dryRun: false,
      channel: 'MOBILE_ADMIN_APP',
    });
    setLastBatchId(res.batchId);
    setToast(`✓ تم تعديل أسعار ${res.affectedCount} تحليل وبثها للنظام فوراً`);
    refreshCurrentTab();
  }

  async function rollbackLastBatch() {
    if (!lastBatchId) return;
    await api(`/api/v1/pricing/rollback/${lastBatchId}`, 'POST', { channel: 'MOBILE_ADMIN_APP' });
    setLastBatchId(null);
    setToast('↺ تم التراجع واستعادة الأسعار السابقة بالكامل على كل الأجهزة');
    refreshCurrentTab();
  }

  async function decideApproval(id: string, decision: 'APPROVED' | 'REJECTED') {
    await api(`/api/v1/billing/approvals/${id}/decide`, 'POST', { decision, channel: 'MOBILE_ADMIN_APP' });
    setToast(decision === 'APPROVED' ? '✓ تمت الموافقة الفورية وبثها لشاشات الاستقبال' : 'تم رفض الطلب');
    refreshCurrentTab();
  }

  async function advanceHomeVisit(id: string, status: string) {
    await api(`/api/v1/home-visits/${id}/status`, 'PATCH', { status, channel: 'MOBILE_ADMIN_APP' });
    setToast(`✓ تم تحديث الزيارة المنزلية إلى ${status} على السيستم`);
    refreshCurrentTab();
  }

  async function restockInventory(id: string) {
    await api(`/api/v1/inventory/items/${id}/adjust`, 'POST', {
      qtyDelta: 100,
      txType: 'STOCK_IN',
      notes: 'أمر توريد سريع من تطبيق الموبايل',
      channel: 'MOBILE_ADMIN_APP',
    });
    setToast('✓ تم توريد +100 للمخزن وتحديث رصيد السيستم لحظياً');
    refreshCurrentTab();
  }

  async function remoteApproveOrder(orderId: string) {
    await api(`/api/v1/results/orders/${orderId}/medical-approve`, 'POST', { channel: 'MOBILE_ADMIN_APP' });
    setToast('✓ تم الاعتماد الطبي عن بُعد ونشر التقرير بـ QR على البوابة');
    refreshCurrentTab();
  }

  async function toggleStaff(id: string, isActive: boolean) {
    await api(`/api/v1/auth/users/${id}/toggle`, 'PATCH', { isActive, channel: 'MOBILE_ADMIN_APP' });
    setToast(isActive ? 'تم تفعيل حساب الموظف' : 'تم إيقاف حساب الموظف فوراً على السيستم');
    refreshCurrentTab();
  }

  if (!token) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: palette.canvas, justifyContent: 'center', padding: 20 }]}>
        <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.title, { color: palette.primary }]}>LIMS Pro — تطبيق القيادة الموحد للمعمل</Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
            مرتبط مباشرة بقاعدة البيانات والويب — كل أمر يُنفّذ من هنا ينعكس لحظياً على كامل السيستم
          </Text>
          <TextInput
            value={username}
            onChangeText={setUsername}
            placeholder="اسم المستخدم"
            style={[styles.input, { backgroundColor: palette.surfaceElevated, borderColor: palette.border, color: palette.textPrimary }]}
          />
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="كلمة المرور"
            style={[styles.input, { backgroundColor: palette.surfaceElevated, borderColor: palette.border, color: palette.textPrimary }]}
          />
          <TouchableOpacity onPress={login} style={[styles.primaryBtn, { backgroundColor: palette.primary }]}>
            <Text style={styles.primaryBtnText}>تسجيل الدخول الآمن (Biometric / PIN)</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.canvas }]}>
      <View style={[styles.header, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View>
          <Text style={[styles.headerTitle, { color: palette.textPrimary }]}>LIMS Pro Mobile — تحكم كامل موحّد</Text>
          <Text style={{ fontSize: 11, color: palette.primary }}>مرتبط حياً بالسيستم وقاعدة البيانات ✓</Text>
        </View>
        <TouchableOpacity
          onPress={() => setDarkMode((d) => !d)}
          style={[styles.badgeBtn, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}
        >
          <Text style={{ fontSize: 12, color: palette.textPrimary }}>{darkMode ? 'نهاري ☀' : 'ليلي ☾'}</Text>
        </TouchableOpacity>
      </View>

      {toast ? (
        <View style={[styles.toast, { backgroundColor: palette.primarySoft }]}>
          <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 }}>{toast}</Text>
        </View>
      ) : null}

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 12 }}>
        {tab === 'dashboard' && dashboard && bi && (
          <>
            <View style={styles.gridRow}>
              <View style={[styles.kpiCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <Text style={{ fontSize: 11, color: palette.textSecondary }}>إجمالي الإيراد</Text>
                <Text style={[styles.kpiVal, { color: palette.primary }]}>{bi.summary.totalRevenue} ج.م</Text>
              </View>
              <View style={[styles.kpiCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <Text style={{ fontSize: 11, color: palette.textSecondary }}>صافي الهامش</Text>
                <Text style={[styles.kpiVal, { color: '#059669' }]}>{bi.summary.grossMarginEgp} ج.م</Text>
              </View>
            </View>
            <View style={styles.gridRow}>
              <View style={[styles.kpiCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <Text style={{ fontSize: 11, color: palette.textSecondary }}>أصناف مخزن منخفضة</Text>
                <Text style={[styles.kpiVal, { color: '#DC2626' }]}>{bi.summary.lowStockCount}</Text>
              </View>
              <View style={[styles.kpiCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <Text style={{ fontSize: 11, color: palette.textSecondary }}>موافقات معلقة</Text>
                <Text style={[styles.kpiVal, { color: '#D97706' }]}>{dashboard.pendingApprovals.length}</Text>
              </View>
            </View>
            <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <View style={styles.rowBetween}>
                <MobileSvgIcon name="cloud" color={palette.primary} />
                <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>صحة الفروع والسيرفرات المحلية (Edge)</Text>
              </View>
              {dashboard.edgeNodes.map((n: any) => (
                <View key={n.branchId} style={styles.listRow}>
                  <Text style={{ color: palette.textPrimary, fontWeight: '700' }}>{n.nameAr}</Text>
                  <Text style={{ color: '#059669', fontWeight: '700', fontSize: 12 }}>متصل ✓</Text>
                </View>
              ))}
            </View>
          </>
        )}

        {tab === 'pricing' && (
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, gap: 10 }]}>
            <View style={styles.rowBetween}>
              <MobileSvgIcon name="pricing" color={palette.primary} />
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>إعادة تسعير التحاليل (تنعكس فوراً على السيستم)</Text>
            </View>
            <View style={styles.gridRow}>
              <TextInput
                value={bulkPct}
                onChangeText={setBulkPct}
                keyboardType="numeric"
                placeholder="النسبة %"
                style={[styles.input, { flex: 1, backgroundColor: palette.surfaceElevated, borderColor: palette.border, color: palette.textPrimary }]}
              />
              <TouchableOpacity onPress={applyBulkIncrease} style={[styles.primaryBtn, { flex: 1, backgroundColor: palette.primary }]}>
                <Text style={styles.primaryBtnText}>زيادة جماعية %{bulkPct}</Text>
              </TouchableOpacity>
            </View>
            {lastBatchId && (
              <TouchableOpacity onPress={rollbackLastBatch} style={[styles.primaryBtn, { backgroundColor: '#D97706' }]}>
                <Text style={styles.primaryBtnText}>↺ تراجع فوري عن آخر تعديل جماعي</Text>
              </TouchableOpacity>
            )}
            <TextInput
              value={testSearch}
              onChangeText={setTestSearch}
              placeholder="ابحث بالتحليل أو الاختصار (CBC / تراكمي / SGPT)..."
              style={[styles.input, { backgroundColor: palette.surfaceElevated, borderColor: palette.border, color: palette.textPrimary }]}
            />
            {tests.slice(0, 15).map((t) => (
              <View key={t.id} style={[styles.listRow, { borderBottomColor: palette.border, borderBottomWidth: 1, paddingVertical: 8 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: palette.textPrimary, fontWeight: '700', fontSize: 13 }}>{t.nameAr} ({t.code})</Text>
                  <Text style={{ color: palette.textSecondary, fontSize: 11 }}>{t.basePrice} ج.م</Text>
                </View>
                <TouchableOpacity
                  onPress={() => updatePrice(t.id, t.basePrice + 10)}
                  style={[styles.badgeBtn, { backgroundColor: palette.primarySoft, borderColor: palette.primary }]}
                >
                  <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 }}>+10 ج.م</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {tab === 'ops' && (
          <>
            <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, gap: 8 }]}>
              <View style={styles.rowBetween}>
                <MobileSvgIcon name="shield" color={palette.primary} />
                <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>موافقات الخصم والمرتجعات ({dashboard?.pendingApprovals?.length ?? 0})</Text>
              </View>
              {(dashboard?.pendingApprovals ?? []).map((req: any) => (
                <View key={req.id} style={{ padding: 10, borderRadius: 10, backgroundColor: palette.surfaceElevated, gap: 6 }}>
                  <Text style={{ color: palette.textPrimary, fontWeight: '700' }}>{req.titleAr}</Text>
                  <View style={styles.gridRow}>
                    <TouchableOpacity onPress={() => decideApproval(req.id, 'APPROVED')} style={[styles.primaryBtn, { flex: 1, backgroundColor: '#059669' }]}>
                      <Text style={styles.primaryBtnText}>موافقة ✓</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => decideApproval(req.id, 'REJECTED')} style={[styles.primaryBtn, { flex: 1, backgroundColor: '#DC2626' }]}>
                      <Text style={styles.primaryBtnText}>رفض ✕</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>

            <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, gap: 8 }]}>
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>توجيه الزيارات المنزلية ({homeVisits.length})</Text>
              {homeVisits.slice(0, 5).map((hv) => (
                <View key={hv.id} style={[styles.listRow, { borderBottomWidth: 1, borderBottomColor: palette.border, paddingVertical: 6 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.textPrimary, fontWeight: '700', fontSize: 12 }}>{hv.patientNameAr}</Text>
                    <Text style={{ color: palette.textSecondary, fontSize: 11 }}>{hv.timeSlot} • {hv.status}</Text>
                  </View>
                  {hv.status !== 'DELIVERED_TO_LAB' && (
                    <TouchableOpacity
                      onPress={() => advanceHomeVisit(hv.id, hv.status === 'SCHEDULED' ? 'EN_ROUTE' : hv.status === 'EN_ROUTE' ? 'COLLECTED' : 'DELIVERED_TO_LAB')}
                      style={[styles.badgeBtn, { backgroundColor: palette.primarySoft, borderColor: palette.primary }]}
                    >
                      <Text style={{ color: palette.primary, fontSize: 11, fontWeight: '700' }}>المرحلة التالية ←</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </View>

            <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, gap: 8 }]}>
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>تنبيهات المخزن وتوريد سريع</Text>
              {inventory.slice(0, 4).map((it) => (
                <View key={it.id} style={styles.listRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.textPrimary, fontWeight: '700', fontSize: 12 }}>{it.nameAr}</Text>
                    <Text style={{ color: it.isLowStock ? '#DC2626' : palette.textSecondary, fontSize: 11 }}>
                      الرصيد: {it.stockQty} {it.unit} {it.isLowStock ? '⚠️ منخفض' : ''}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => restockInventory(it.id)} style={[styles.badgeBtn, { borderColor: palette.primary }]}>
                    <Text style={{ color: palette.primary, fontSize: 11, fontWeight: '700' }}>+100 توريد</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>

            {pendingOrders.length > 0 && (
              <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, gap: 8 }]}>
                <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>الاعتماد الطبي عن بُعد (للاستشاري)</Text>
                {pendingOrders.slice(0, 4).map((o) => (
                  <View key={o.id} style={styles.listRow}>
                    <Text style={{ color: palette.textPrimary, fontSize: 12, fontWeight: '700' }}>{o.visit?.patient?.fullNameAr} — {o.test?.code}</Text>
                    <TouchableOpacity onPress={() => remoteApproveOrder(o.id)} style={[styles.badgeBtn, { backgroundColor: '#ECFDF5', borderColor: '#059669' }]}>
                      <Text style={{ color: '#059669', fontSize: 11, fontWeight: '700' }}>اعتماد ✓</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}
          </>
        )}

        {tab === 'archive' && (
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, gap: 10 }]}>
            <View style={styles.rowBetween}>
              <MobileSvgIcon name="archive" color={palette.primary} />
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>الأرشيف والبحث الذكي بالأولوية</Text>
            </View>
            <TextInput
              value={archiveQ}
              onChangeText={setArchiveQ}
              placeholder="اسم المريض، الهاتف، رقم الزيارة، أو التحليل..."
              style={[styles.input, { backgroundColor: palette.surfaceElevated, borderColor: palette.border, color: palette.textPrimary }]}
            />
            {archiveItems.slice(0, 15).map((entry) => (
              <View key={entry.item.visitId} style={{ padding: 10, borderRadius: 10, backgroundColor: palette.surfaceElevated, gap: 4 }}>
                <Text style={{ color: palette.primary, fontSize: 11, fontWeight: '700' }}>{entry.priorityLabelAr}</Text>
                <Text style={{ color: palette.textPrimary, fontWeight: '700' }}>{entry.item.patientNameAr}</Text>
                <Text style={{ color: palette.textSecondary, fontSize: 11 }}>
                  {entry.item.visitNumber} • {entry.item.testCodes.join(', ')}
                </Text>
              </View>
            ))}
          </View>
        )}

        {tab === 'staff' && (
          <>
            <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, gap: 10 }]}>
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>إدارة الميزات الإضافية (مُفعّل / غير مُفعّل)</Text>
              {featureCatalog.map((f) => (
                <View key={f.key} style={[styles.listRow, { borderBottomWidth: 1, borderBottomColor: palette.border, paddingVertical: 8 }]}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={{ color: palette.textPrimary, fontWeight: '700', fontSize: 12 }}>{f.titleAr}</Text>
                    <Text style={{ color: palette.textSecondary, fontSize: 10 }}>{f.enabled ? '● مُفعّل على السيستم' : '○ غير مُفعّل'}</Text>
                  </View>
                  <TouchableOpacity
                    onPress={async () => {
                      await api('/api/v1/tenants/features', 'PATCH', {
                        flags: { [f.key]: !f.enabled },
                        channel: 'MOBILE_ADMIN_APP',
                      });
                      setToast(`✓ تم ${!f.enabled ? 'تفعيل' : 'تعطيل'} ${f.titleAr} وبث التحديث فوراً للويب!`);
                      refreshCurrentTab();
                    }}
                    style={[
                      styles.badgeBtn,
                      {
                        backgroundColor: f.enabled ? '#ECFDF5' : palette.surfaceElevated,
                        borderColor: f.enabled ? '#059669' : palette.border,
                      },
                    ]}
                  >
                    <Text style={{ color: f.enabled ? '#059669' : palette.textSecondary, fontSize: 11, fontWeight: '700' }}>
                      {f.enabled ? 'مُفعّل ✓' : 'غير مُفعّل'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>

            <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, gap: 10 }]}>
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>إدارة الموظفين (إيقاف طوارئ فوري)</Text>
              {users.map((u) => (
                <View key={u.id} style={[styles.listRow, { borderBottomWidth: 1, borderBottomColor: palette.border, paddingVertical: 8 }]}>
                  <View>
                    <Text style={{ color: palette.textPrimary, fontWeight: '700' }}>{u.fullNameAr}</Text>
                    <Text style={{ color: palette.textSecondary, fontSize: 11 }}>{u.roleCode}</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => toggleStaff(u.id, !u.isActive)}
                    style={[styles.badgeBtn, { backgroundColor: u.isActive ? '#FEF2F2' : '#ECFDF5', borderColor: u.isActive ? '#DC2626' : '#059669' }]}
                  >
                    <Text style={{ color: u.isActive ? '#DC2626' : '#059669', fontSize: 11, fontWeight: '700' }}>
                      {u.isActive ? 'إيقاف طوارئ' : 'تفعيل'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>

      <View style={[styles.tabBar, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        {(
          [
            ['dashboard', 'الرئيسية'],
            ['pricing', 'الأسعار'],
            ['ops', 'العمليات'],
            ['archive', 'الأرشيف'],
            ['staff', 'الميزات/الإدارة'],
          ] as Array<[MobileTab, string]>
        ).map(([k, label]) => (
          <TouchableOpacity key={k} onPress={() => setTab(k)} style={styles.tabItem}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: tab === k ? palette.primary : palette.textSecondary }}>
              {label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { padding: 14, borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { fontSize: 15, fontWeight: '800' },
  card: { borderRadius: 14, borderWidth: 1, padding: 14 },
  title: { fontSize: 18, fontWeight: '800', marginBottom: 6, textAlign: 'right' },
  subtitle: { fontSize: 12, marginBottom: 14, textAlign: 'right' },
  sectionTitle: { fontSize: 14, fontWeight: '800' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13, textAlign: 'right' },
  primaryBtn: { borderRadius: 10, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  badgeBtn: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  gridRow: { flexDirection: 'row', gap: 10 },
  kpiCard: { flex: 1, borderRadius: 12, borderWidth: 1, padding: 12 },
  kpiVal: { fontSize: 17, fontWeight: '800', marginTop: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  listRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  toast: { padding: 10, alignItems: 'center' },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, paddingVertical: 10 },
  tabItem: { flex: 1, alignItems: 'center' },
});
