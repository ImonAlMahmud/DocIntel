'use client';
import { FileText, FileSpreadsheet, Image as ImageIcon } from 'lucide-react';
import { STATUS_DOT, STATUS_STYLE } from '@/lib/api';

export function Badge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${STATUS_STYLE[status] || 'bg-slate-100 text-slate-700'}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status] || 'bg-slate-400'}`} />
      {status.replace('_', ' ')}
    </span>
  );
}

export function ProgressBar({ value, status }: { value: number; status: string }) {
  const color =
    status === 'failed'
      ? 'bg-rose-500'
      : status === 'needs_review'
        ? 'bg-amber-500'
        : status === 'completed'
          ? 'bg-emerald-500'
          : 'bg-sky-500';
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100 ring-1 ring-slate-200/70" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${color} transition-all duration-300`} style={{ width: `${value}%` }} />
      </div>
      <span className="w-8 text-xs font-medium tabular-nums text-slate-500">{value}%</span>
    </div>
  );
}

export function FileIcon({ filename }: { filename: string }) {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf')) {
    return (
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600 ring-1 ring-rose-100">
        <FileText className="h-4 w-4" />
      </div>
    );
  }
  if (/\.(xlsx?|csv)$/i.test(lower)) {
    return (
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
        <FileSpreadsheet className="h-4 w-4" />
      </div>
    );
  }
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600 ring-1 ring-sky-100">
      <ImageIcon className="h-4 w-4" />
    </div>
  );
}

export function Card({
  title,
  subtitle,
  children,
  right,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs ${className}`}>
      {(title || right) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            {title && <h2 className="text-base font-semibold text-slate-900">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}
