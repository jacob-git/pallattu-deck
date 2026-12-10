import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pallattu Next.js + Tailwind Starter',
  description: 'Embeddable Dashboard Studio, editable data table, and native SVG charts in Next.js App Router.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
