'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FileText, Search, GitCompareArrows } from 'lucide-react';

const LINKS = [
  { href: '/', label: 'Documents', icon: FileText, match: (p: string) => p === '/' || p.startsWith('/documents') },
  { href: '/search', label: 'Search', icon: Search, match: (p: string) => p.startsWith('/search') },
  { href: '/reconcile', label: 'Cross-verify', icon: GitCompareArrows, match: (p: string) => p.startsWith('/reconcile') },
];

export function Nav() {
  const pathname = usePathname() || '/';
  return (
    <header className="sticky top-0 z-30 border-b border-[#171717]/8 bg-white">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between px-6">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5 text-[#171717]">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="16" height="16" rx="4" fill="#171717" />
              <path d="M6 7.5h8M6 10.5h5M6 13.5h6.5" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span className="text-[16px] font-medium tracking-[-0.01em]">DocIntel</span>
          </Link>

          <nav className="flex items-center gap-1">
            {LINKS.map(({ href, label, icon: Icon, match }) => {
              const active = match(pathname);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex h-9 items-center gap-2 rounded-lg px-3 text-[14px] font-medium transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    active
                      ? 'bg-[#f4f4f5] text-[#171717]'
                      : 'text-[#525252] hover:bg-[#f4f4f5]/60 hover:text-[#171717]'
                  }`}
                >
                  <Icon className="h-4 w-4 text-current" strokeWidth={1.5} />
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden items-center gap-2 text-[12px] font-mono text-[#737373] sm:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-[#16a34a]" />
          Worker ready
        </div>
      </div>
    </header>
  );
}
