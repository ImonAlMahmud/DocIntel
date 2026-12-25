'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, Clock, FileCheck2, Loader2, RefreshCw, Search, Trash2, UploadCloud, X, XCircle,
} from 'lucide-react';
import { api, Doc, fmtBytes } from '@/lib/api';
import { Badge, Card, FileIcon, ProgressBar } from '@/components/ui';

const ACCEPT = '.pdf,.jpg,.jpeg,.png,.tif,.tiff,.xlsx,.xls,.csv';

const STAT_CARDS = [
  { label: 'Queued', status: 'queued', icon: Clock, accent: 'text-slate-600 bg-slate-100', ring: 'ring-slate-400' },
  { label: 'Processing', status: 'processing', icon: Loader2, accent: 'text-sky-600 bg-sky-50', ring: 'ring-sky-500' },
  { label: 'Completed', status: 'completed', icon: CheckCircle2, accent: 'text-emerald-600 bg-emerald-50', ring: 'ring-emerald-500' },
  { label: 'Needs review', status: 'needs_review', icon: AlertTriangle, accent: 'text-amber-600 bg-amber-50', ring: 'ring-amber-500' },
  { label: 'Failed', status: 'failed', icon: XCircle, accent: 'text-rose-600 bg-rose-50', ring: 'ring-rose-500' },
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Document Pipeline</h1>
          <p className="mt-1 text-sm text-slate-500">Upload invoices, receipts, scans, and spreadsheets for automated AI extraction and validation.</p>
        </div>
        {metrics && (
          <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600 shadow-xs">
            <div className="flex items-center gap-1.5">
              <FileCheck2 className="h-4 w-4 text-indigo-600" />
              <span><b className="font-semibold text-slate-900 tabular-nums">{metrics.invoices?.total ?? 0}</b> invoices extracted</span>
            </div>
            <span className="h-3 w-px bg-slate-200" />
            <div>Avg time: <b className="font-semibold text-slate-900 tabular-nums">{((metrics.processing?.avg_ms ?? 0) / 1000).toFixed(2)}s</b></div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {STAT_CARDS.map(({ label, status: s, icon: Icon, accent, ring }) => {
          const active = status === s;
          return (
            <button
              key={s}
              onClick={() => setStatus(active ? '' : s)}
              className={`group flex items-center justify-between rounded-xl border bg-white p-4 text-left shadow-xs transition-all hover:border-slate-300 ${
                active ? `border-transparent ring-2 ${ring}` : 'border-slate-200/90'
              }`}
            >
              <div>
                <div className="text-xs font-medium text-slate-500">{label}</div>
                <div className="mt-1 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">{counts(s)}</div>
              </div>
              <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${accent} transition-transform group-hover:scale-105`}>
                <Icon className={`h-5 w-5 ${s === 'processing' && counts(s) > 0 ? 'animate-spin' : ''}`} />
              </div>
            </button>
          );
        })}
      </div>

      <Card title="Upload documents" subtitle="Supports batch upload up to 50 files per request">
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}
          onClick={() => input.current?.click()}
          className={`group cursor-pointer rounded-xl border-2 border-dashed p-8 text-center transition-all ${
            drag
              ? 'border-indigo-500 bg-indigo-50/70'
              : 'border-slate-300 bg-slate-50/50 hover:border-indigo-400 hover:bg-indigo-50/30'
          }`}
        >
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100 transition-transform group-hover:scale-110">
            <UploadCloud className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-slate-800">Drag &amp; drop files here, or <span className="text-indigo-600">browse computer</span></p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
            {['PDF', 'JPG / PNG', 'TIFF', 'XLSX / XLS', 'CSV'].map((ext) => (
              <span key={ext} className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">{ext}</span>
            ))}
          </div>
          <input id="file-upload" name="files" ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => e.target.files && upload(e.target.files)} />
        </div>

        {upPct !== null && (
          <div className="mt-4 rounded-lg border border-indigo-100 bg-indigo-50/50 p-3 text-sm">
            <div className="mb-1.5 flex items-center justify-between font-medium text-indigo-900">
              <span>Uploading files…</span>
              <span className="tabular-nums">{upPct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-indigo-100">
              <div className="h-full rounded-full bg-indigo-600 transition-all duration-150" style={{ width: `${upPct}%` }} />
            </div>
          </div>
        )}

        {msgs.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {msgs.map((m) => (
              <div key={m} className="flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                <span>{m}</span>
                <button onClick={() => setMsgs(msgs.filter((x) => x !== m))} className="text-rose-500 hover:text-rose-700"><X className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card
        title="Processed Documents"
        subtitle={status ? `Filtered by status: ${status.replace('_', ' ')}` : 'All uploaded documents'}
        right={
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {status && (
              <button onClick={() => setStatus('')} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100">
                <X className="h-3.5 w-3.5" /> Clear status
              </button>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
              <input
                id="filter-filename"
                name="q"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Filter by filename…"
                className="w-48 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            {counts('failed') > 0 && (
              <button
                onClick={() => api.reprocessFailed().then(load)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-rose-700"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Reprocess failed ({counts('failed')})
              </button>
            )}
          </div>
        }
      >
        {err && <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">API error: {err}</div>}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-2.5 pr-4">Document</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Progress</th>
                <th className="px-3 py-2.5">Pages</th>
                <th className="px-3 py-2.5">Invoices</th>
                <th className="px-3 py-2.5">Issues</th>
                <th className="px-3 py-2.5">Uploaded</th>
                <th className="py-2.5 pl-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {docs.map((d) => (
                <tr key={d.id} className="group transition-colors hover:bg-slate-50/80">
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-3">
                      <FileIcon filename={d.filename} />
                      <div className="min-w-0">
                        <Link href={`/documents/${d.id}`} className="block truncate font-semibold text-slate-900 hover:text-indigo-600">
                          {d.filename}
                        </Link>
                        <div className="text-xs text-slate-400">{fmtBytes(d.size_bytes)}</div>
                        {d.error && <div className="mt-0.5 max-w-xs truncate text-xs text-rose-600" title={d.error}>{d.error}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3"><Badge status={d.status} /></td>
                  <td className="px-3 py-3"><ProgressBar value={d.progress} status={d.status} /></td>
                  <td className="px-3 py-3 tabular-nums text-slate-600">{d.page_count ?? '—'}</td>
                  <td className="px-3 py-3 tabular-nums font-medium text-slate-800">{d.invoice_count}</td>
                  <td className="px-3 py-3">
                    {d.error_count > 0 ? (
                      <span className="inline-flex items-center rounded-md bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 tabular-nums">
                        {d.error_count}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">0</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-xs text-slate-500 whitespace-nowrap">{new Date(d.created_at).toLocaleString()}</td>
                  <td className="py-3 pl-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      {d.status === 'failed' && (
                        <button title="Reprocess" onClick={() => api.reprocess(d.id).then(load)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600">
                          <RefreshCw className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        title="Delete"
                        onClick={() => confirm(`Delete "${d.filename}"?`) && api.remove(d.id).then(load)}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!docs.length && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-slate-500">
                    No documents found. Upload files above to start processing.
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
