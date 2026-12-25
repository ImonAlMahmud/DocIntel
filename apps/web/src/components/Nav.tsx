'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FileText, Search, GitCompareArrows, Sparkles } from 'lucide-react';

const LINKS = [
  { href: '/', label: 'Documents', icon: FileText, match: (p: string) => p === '/' || p.startsWith('/documents') },
  { href: '/search', label: 'Search', icon: Search, match: (p: string) => p.startsWith('/search') },
  { href: '/reconcile', label: 'Cross-verify', icon: GitCompareArrows, match: (p: string) => p.startsWith('/reconcile') },
];

export function Nav() {
  const pathname = usePathname() || '/';
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm transition-transform group-hover:scale-105">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900">DocIntel</span>
              <span className="block text-[11px] font-medium leading-none text-slate-500">Document Intelligence</span>
            </div>
          </Link>

          <nav className="flex items-center gap-1">
            {LINKS.map(({ href, label, icon: Icon, match }) => {
              const active = match(pathname);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/70 px-3 py-1 text-xs font-medium text-emerald-700 sm:flex">
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          Pipeline Ready
        </div>
      </div>
    </header>
  );
}
