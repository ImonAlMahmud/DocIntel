import './globals.css';
import type { Metadata } from 'next';
import { IBM_Plex_Sans, IBM_Plex_Mono } from 'next/font/google';
import { Nav } from '@/components/Nav';

const sans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
});

const mono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'DocIntel — Document Intelligence',
  description: 'Document ingestion, extraction, validation, and semantic search',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen bg-[#fafafa] text-[#171717]">
        <Nav />
        <main className="mx-auto max-w-[1440px] space-y-6 px-6 py-6">{children}</main>
        <footer className="mx-auto max-w-[1440px] border-t border-[#171717]/8 px-6 py-4 text-[12px] text-[#737373]">
          Project by <span className="font-medium text-[#525252]">Mahmudur Rahman Imon</span> ·{' '}
          <a href="https://www.imonmrahman.com" target="_blank" rel="noreferrer" className="font-mono hover:text-[#171717]">
            www.imonmrahman.com
          </a>
        </footer>
      </body>
    </html>
  );
}
