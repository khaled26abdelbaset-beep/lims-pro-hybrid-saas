import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'بوابة نتائج المرضى والتحقق بـ QR — LIMS Cloud Portal',
  description: 'استعرض وحمّل نتائج تحاليلك الطبية المعتمدة وتحقق من أصالة التقارير عبر رمز QR',
};

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
