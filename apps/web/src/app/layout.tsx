import './globals.css';
import type { Metadata } from 'next';
import { Nav } from '@/components/Nav';

export const metadata: Metadata = {
  title: 'DocIntel — AI Document Intelligence',
  description: 'Automated document ingestion, OCR, structured extraction, validation & semantic search',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <Nav />
        <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">{children}</main>
      </body>
    </html>
  );
}
