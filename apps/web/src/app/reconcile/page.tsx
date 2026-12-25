'use client';
import { useEffect, useState } from 'react';
import { ArrowLeftRight, GitCompareArrows } from 'lucide-react';
import { api, Doc } from '@/lib/api';
import { Badge, Card } from '@/components/ui';

export default function Reconcile() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [out, setOut] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.docs().then(setDocs).catch((e) => setErr(e.message)); }, []);
  const usable = docs.filter((d) => d.invoice_count > 0);

  async function compare() {
    setBusy(true); setErr('');
    try { setOut(await api.reconcile(a, b)); } catch (e: any) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Cross-Verification</h1>
        <p className="mt-1 text-sm text-slate-500">Compare invoices across two documents (PDF ↔ PDF or PDF ↔ Excel) matched on invoice number.</p>
      </div>

      <Card title="Select Documents to Compare">
        <div className="flex flex-col items-stretch gap-3 md:flex-row md:items-end">
          <label htmlFor="doc-a" className="flex-1 text-xs font-medium text-slate-600">
            Document A (Source)
            <select id="doc-a" name="docA" value={a} onChange={(e) => setA(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none">
              <option value="">Select first document…</option>
              {usable.map((d) => <option key={d.id} value={d.id}>{d.filename} ({d.invoice_count} inv)</option>)}
            </select>
          </label>

          <button
            type="button"
            title="Swap documents"
            onClick={() => { const t = a; setA(b); setB(t); }}
            className="flex h-9 w-9 shrink-0 items-center justify-center self-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 md:mb-0.5"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>

          <label htmlFor="doc-b" className="flex-1 text-xs font-medium text-slate-600">
            Document B (Target)
            <select id="doc-b" name="docB" value={b} onChange={(e) => setB(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none">
              <option value="">Select second document…</option>
              {usable.map((d) => <option key={d.id} value={d.id}>{d.filename} ({d.invoice_count} inv)</option>)}
            </select>
          </label>

          <button
            disabled={!a || !b || a === b || busy}
            onClick={compare}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <GitCompareArrows className="h-4 w-4" /> {busy ? 'Comparing…' : 'Compare'}
          </button>
        </div>
        {err && <p className="mt-3 text-sm text-rose-600">{err}</p>}
      </Card>

      {out && (
        <Card
          title="Verification Results"
          right={
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className="rounded-md bg-slate-100 px-2.5 py-1 text-slate-700">Total: {out.summary?.total ?? out.results.length}</span>
              <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-emerald-700">Matched: {out.summary?.match ?? 0}</span>
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr><th className="py-2.5">Invoice Number</th><th className="px-3 py-2.5">Status</th><th className="py-2.5">Field Differences</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {out.results.map((r: any, i: number) => (
                  <tr key={i} className="hover:bg-slate-50/70">
                    <td className="py-3 font-semibold text-slate-900">{r.invoice_number || '(no number)'}</td>
                    <td className="px-3 py-3">
                      <Badge status={r.status === 'match' ? 'ok' : r.status === 'mismatch' ? 'failed' : 'needs_review'} />
                    </td>
                    <td className="py-3">
                      {r.differences.length ? (
                        <div className="space-y-1">
                          {r.differences.map((d: any) => (
                            <div key={d.field} className="inline-flex items-center gap-1.5 rounded bg-rose-50 px-2 py-0.5 text-xs text-rose-800 mr-2">
                              <b className="font-semibold">{d.field}:</b> <span>{String(d.a)}</span> <span className="text-rose-400">≠</span> <span>{String(d.b)}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">{r.status === 'match' ? 'All fields match' : r.status.replace('_', ' ')}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
