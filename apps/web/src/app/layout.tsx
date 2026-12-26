import type { Metadata } from 'next';
import './globals.css';
import { LimsProvider } from '@/context/LimsContext';

export const metadata: Metadata = {
  title: 'LIMS Pro — نظام إدارة معامل التحاليل الطبية (ISO 15189 Hybrid SaaS)',
  description: 'منظومة متكاملة لإدارة معامل التحاليل الطبية بنظام هجين (محلي + سحابي + تطبيق موبايل إداري) ومعايير ISO 15189 وISO 9241',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body className="font-arabic antialiased bg-canvas text-ink min-h-screen">
        <LimsProvider>{children}</LimsProvider>
      </body>
    </html>
  );
}
