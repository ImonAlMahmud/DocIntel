'use client';
import { FileText, FileSpreadsheet, Image as ImageIcon } from 'lucide-react';
import { STATUS_DOT, STATUS_STYLE } from '@/lib/api';

export function Badge({ status }: { status: string }) {
  const label = status.replace('_', ' ');
  const text = label.charAt(0).toUpperCase() + label.slice(1);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[12px] font-medium ${STATUS_STYLE[status] || 'bg-[#f4f4f5] text-[#525252]'}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status] || 'bg-[#737373]'}`} />
      {text}
    </span>
  );
}

export function ProgressBar({ value, status }: { value: number; status: string }) {
  const color =
    status === 'failed'
      ? 'bg-[#dc2626]'
      : status === 'needs_review'
        ? 'bg-[#d97706]'
        : status === 'completed'
          ? 'bg-[#16a34a]'
          : 'bg-[#1d4ed8]';
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[#f4f4f5] ring-1 ring-[#171717]/8" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${color} transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]`} style={{ width: `${value}%` }} />
      </div>
      <span className="w-9 font-mono text-[12px] tabular-nums text-[#737373]">{value}%</span>
    </div>
  );
}

export function FileIcon({ filename }: { filename: string }) {
  const lower = filename.toLowerCase();
  const Icon = /\.(xlsx?|csv)$/i.test(lower) ? FileSpreadsheet : lower.endsWith('.pdf') ? FileText : ImageIcon;
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f4f4f5] text-[#525252]">
      <Icon className="h-4 w-4" strokeWidth={1.5} />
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
    <section className={`rounded-xl border border-[#171717]/8 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ${className}`}>
      {(title || right) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#171717]/8 pb-3">
          <div>
            {title && <h2 className="text-[15px] font-medium text-[#171717]">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[13px] text-[#737373]">{subtitle}</p>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}
