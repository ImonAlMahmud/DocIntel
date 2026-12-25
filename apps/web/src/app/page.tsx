'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Search, Trash2, Upload, X } from 'lucide-react';
import { api, Doc, fmtBytes } from '@/lib/api';
import { Badge, Card, FileIcon, ProgressBar } from '@/components/ui';

const ACCEPT = '.pdf,.jpg,.jpeg,.png,.tif,.tiff,.xlsx,.xls,.csv';

const STAT_CARDS = [
  { label: 'Queued', status: 'queued' },
  { label: 'Processing', status: 'processing' },
  { label: 'Completed', status: 'completed' },
  { label: 'Needs review', status: 'needs_review' },
  { label: 'Failed', status: 'failed' },
];

export default function Home() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [upPct, setUpPct] = useState<number | null>(null);
  const [msgs, setMsgs] = useState<string[]>([]);
  const [drag, setDrag] = useState(false);
  const [metrics, setMetrics] = useState<any>(null);
  const [err, setErr] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setDocs(await api.docs(q, status));
      setMetrics(await api.metrics());
      setErr('');
    } catch (e: any) { setErr(e.message); }
  }, [q, status]);

  useEffect(() => {
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [load]);

  async function upload(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    setUpPct(0); setMsgs([]);
    try {
      const res = await api.upload(list, setUpPct);
      setMsgs(res.documents.filter((d) => !d.accepted).map((d) => `${d.filename}: ${d.error}`));
    } catch (e: any) { setMsgs([`Upload failed: ${e.message}`]); }
    setUpPct(null);
    load();
  }

  const counts = (s: string) => metrics?.documents_by_status?.find((x: any) => x.status === s)?.n ?? 0;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#171717]">Documents</h1>
          <p className="mt-1 text-[14px] text-[#525252]">Ingest, extract, and validate PDFs, scans, and spreadsheets</p>
        </div>
        {metrics && (
          <div className="flex items-center gap-4 rounded-lg border border-[#171717]/8 bg-white px-4 py-2 text-[13px] text-[#525252]">
            <span>
              <span className="font-mono font-medium tabular-nums text-[#171717]">{metrics.invoices?.total ?? 0}</span> records extracted
            </span>
            <span className="h-3 w-px bg-[#171717]/10" />
            <span>
              Mean latency <span className="font-mono font-medium tabular-nums text-[#171717]">{((metrics.processing?.avg_ms ?? 0) / 1000).toFixed(2)}s</span>
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {STAT_CARDS.map(({ label, status: s }) => {
          const active = status === s;
          return (
            <button
              key={s}
              onClick={() => setStatus(active ? '' : s)}
              className={`rounded-xl border p-4 text-left transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                active
                  ? 'border-[#1d4ed8] bg-[#eff6ff]/40'
                  : 'border-[#171717]/8 bg-white hover:bg-[#f4f4f5]/50'
              }`}
            >
              <div className="text-[13px] text-[#525252]">{label}</div>
              <div className="mt-2 font-mono text-[28px] font-medium leading-none tabular-nums text-[#171717]">{counts(s)}</div>
            </button>
          );
        })}
      </div>

      <Card title="Upload documents" subtitle="Up to 50 files per batch">
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}
          onClick={() => input.current?.click()}
          className={`cursor-pointer rounded-lg border border-dashed p-6 text-center transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            drag
              ? 'border-[#1d4ed8] bg-[#eff6ff]/50'
              : 'border-[#171717]/15 bg-[#fafafa] hover:border-[#171717]/30 hover:bg-[#f4f4f5]/60'
          }`}
        >
          <Upload className="mx-auto h-5 w-5 text-[#737373]" strokeWidth={1.5} />
          <p className="mt-2 text-[14px] font-medium text-[#171717]">
            Drop files here, or <span className="text-[#1d4ed8]">browse</span>
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
            {['PDF', 'JPG', 'PNG', 'TIFF', 'XLSX', 'XLS', 'CSV'].map((ext) => (
              <span key={ext} className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] text-[#525252] ring-1 ring-[#171717]/8">
                {ext}
              </span>
            ))}
          </div>
          <input id="file-upload" name="files" ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => e.target.files && upload(e.target.files)} />
        </div>

        {upPct !== null && (
          <div className="mt-4 rounded-lg border border-[#171717]/8 bg-[#f4f4f5] p-3 text-[13px]">
            <div className="mb-2 flex items-center justify-between text-[#171717]">
              <span>Uploading</span>
              <span className="font-mono tabular-nums">{upPct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white">
              <div className="h-full rounded-full bg-[#1d4ed8] transition-[width] duration-150" style={{ width: `${upPct}%` }} />
            </div>
          </div>
        )}

        {msgs.length > 0 && (
          <div className="mt-3 space-y-2">
            {msgs.map((m) => (
              <div key={m} className="flex items-center justify-between rounded-lg border border-[#dc2626]/20 bg-[#fef2f2] px-3 py-2 text-[13px] text-[#b91c1c]">
                <span>{m}</span>
                <button onClick={() => setMsgs(msgs.filter((x) => x !== m))} className="text-[#b91c1c] hover:text-[#171717]"><X className="h-4 w-4" strokeWidth={1.5} /></button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card
        title="Processed files"
        subtitle={status ? `Filtered by ${status.replace('_', ' ')}` : 'All uploaded documents'}
        right={
          <div className="flex flex-wrap items-center gap-2">
            {status && (
              <button onClick={() => setStatus('')} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#171717]/8 bg-[#f4f4f5] px-3 text-[13px] font-medium text-[#525252] transition-colors duration-150 hover:text-[#171717]">
                <X className="h-4 w-4" strokeWidth={1.5} /> Clear filter
              </button>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#737373]" strokeWidth={1.5} />
              <input
                id="filter-filename"
                name="q"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Filter by filename"
                className="h-9 w-52 rounded-lg border border-[#171717]/10 bg-white pl-9 pr-3 text-[14px] text-[#171717] placeholder:text-[#737373] focus:border-[#1d4ed8] focus:outline-none"
              />
            </div>
            {counts('failed') > 0 && (
              <button
                onClick={() => api.reprocessFailed().then(load)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#dc2626] px-3 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[#b91c1c] active:scale-[0.98]"
              >
                <RefreshCw className="h-4 w-4" strokeWidth={1.5} /> Reprocess failed ({counts('failed')})
              </button>
            )}
          </div>
        }
      >
        {err && <div className="mb-3 rounded-lg border border-[#dc2626]/20 bg-[#fef2f2] px-3 py-2 text-[13px] text-[#b91c1c]">API error: {err}</div>}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[14px]">
            <thead className="border-b border-[#171717]/8 text-[12px] font-medium text-[#737373]">
              <tr>
                <th className="py-2.5 pr-4 font-medium">Document</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium">Progress</th>
                <th className="px-3 py-2.5 text-right font-medium">Pages</th>
                <th className="px-3 py-2.5 text-right font-medium">Records</th>
                <th className="px-3 py-2.5 text-right font-medium">Issues</th>
                <th className="px-3 py-2.5 font-medium">Uploaded</th>
                <th className="py-2.5 pl-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#171717]/6">
              {docs.map((d) => (
                <tr key={d.id} className="transition-colors duration-150 hover:bg-[#f4f4f5]/50">
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-3">
                      <FileIcon filename={d.filename} />
                      <div className="min-w-0">
                        <Link href={`/documents/${d.id}`} className="block truncate font-medium text-[#171717] hover:text-[#1d4ed8]">
                          {d.filename}
                        </Link>
                        <div className="font-mono text-[12px] text-[#737373]">{fmtBytes(d.size_bytes)}</div>
                        {d.error && <div className="mt-0.5 max-w-xs truncate text-[12px] text-[#b91c1c]" title={d.error}>{d.error}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3"><Badge status={d.status} /></td>
                  <td className="px-3 py-3"><ProgressBar value={d.progress} status={d.status} /></td>
                  <td className="px-3 py-3 text-right font-mono text-[13px] tabular-nums text-[#525252]">{d.page_count ?? '—'}</td>
                  <td className="px-3 py-3 text-right font-mono text-[13px] tabular-nums text-[#171717]">{d.invoice_count}</td>
                  <td className="px-3 py-3 text-right font-mono text-[13px] tabular-nums">
                    <span className={d.error_count > 0 ? 'font-medium text-[#b91c1c]' : 'text-[#737373]'}>{d.error_count}</span>
                  </td>
                  <td className="px-3 py-3 font-mono text-[12px] text-[#737373] whitespace-nowrap">{new Date(d.created_at).toLocaleString()}</td>
                  <td className="py-3 pl-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      {d.status === 'failed' && (
                        <button title="Reprocess" onClick={() => api.reprocess(d.id).then(load)} className="rounded-md p-1.5 text-[#525252] transition-colors duration-150 hover:bg-[#f4f4f5] hover:text-[#1d4ed8]">
                          <RefreshCw className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      )}
                      <button
                        title="Delete"
                        onClick={() => confirm(`Delete "${d.filename}"?`) && api.remove(d.id).then(load)}
                        className="rounded-md p-1.5 text-[#737373] transition-colors duration-150 hover:bg-[#fef2f2] hover:text-[#b91c1c]"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!docs.length && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[14px] text-[#737373]">
                    No documents yet. Upload files above to begin
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
