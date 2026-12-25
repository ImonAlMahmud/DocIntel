'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Search as SearchIcon, RotateCcw, Sparkles } from 'lucide-react';
import { api, fmt } from '@/lib/api';
import { Badge, Card } from '@/components/ui';

const EMPTY = { q: '', mode: 'hybrid', supplier: '', customer: '', status: '', currency: '', dateFrom: '', dateTo: '', minTotal: '', maxTotal: '' };

export default function SearchPage() {
  const [p, setP] = useState<Record<string, string>>(EMPTY);
  const [rows, setRows] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<any>) => setP({ ...p, [k]: e.target.value });

  async function run(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true); setErr('');
    try { setRows((await api.search(p)).results); } catch (x: any) { setErr(x.message); }
    setBusy(false);
  }

  const inp = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20';

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Search Invoices</h1>
        <p className="mt-1 text-sm text-slate-500">Combine PostgreSQL full-text keyword filtering with Qdrant semantic vector search.</p>
      </div>

      <Card>
        <form onSubmit={run} className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="search-q"
                name="q"
                value={p.q}
                onChange={set('q')}
                placeholder='Search by invoice number, supplier, line item, or meaning (e.g. "office supplies vendor")…'
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
              {(['hybrid', 'keyword', 'semantic'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setP({ ...p, mode: m })}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                    p.mode === m ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <button disabled={busy} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50">
              <Sparkles className="h-4 w-4" /> {busy ? 'Searching…' : 'Search'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 md:grid-cols-4">
            <label htmlFor="f-supplier" className="text-xs font-medium text-slate-500">Supplier
              <input id="f-supplier" name="supplier" placeholder="e.g. Nordic" value={p.supplier} onChange={set('supplier')} className={`mt-1 ${inp}`} />
            </label>
            <label htmlFor="f-customer" className="text-xs font-medium text-slate-500">Customer
              <input id="f-customer" name="customer" placeholder="e.g. Apex" value={p.customer} onChange={set('customer')} className={`mt-1 ${inp}`} />
            </label>
            <label htmlFor="f-status" className="text-xs font-medium text-slate-500">Status
              <select id="f-status" name="status" value={p.status} onChange={set('status')} className={`mt-1 ${inp}`}>
                <option value="">Any status</option><option value="ok">ok</option><option value="needs_review">needs review</option><option value="corrected">corrected</option>
              </select>
            </label>
            <label htmlFor="f-currency" className="text-xs font-medium text-slate-500">Currency
              <input id="f-currency" name="currency" placeholder="USD / EUR / GBP" value={p.currency} onChange={set('currency')} className={`mt-1 ${inp}`} />
            </label>
            <label htmlFor="f-from" className="text-xs font-medium text-slate-500">Date from
              <input id="f-from" name="dateFrom" type="date" value={p.dateFrom} onChange={set('dateFrom')} className={`mt-1 ${inp}`} />
            </label>
            <label htmlFor="f-to" className="text-xs font-medium text-slate-500">Date to
              <input id="f-to" name="dateTo" type="date" value={p.dateTo} onChange={set('dateTo')} className={`mt-1 ${inp}`} />
            </label>
            <label htmlFor="f-min" className="text-xs font-medium text-slate-500">Min total
              <input id="f-min" name="minTotal" type="number" placeholder="0.00" value={p.minTotal} onChange={set('minTotal')} className={`mt-1 ${inp}`} />
            </label>
            <label htmlFor="f-max" className="text-xs font-medium text-slate-500">Max total
              <input id="f-max" name="maxTotal" type="number" placeholder="100000" value={p.maxTotal} onChange={set('maxTotal')} className={`mt-1 ${inp}`} />
            </label>
          </div>

          <div className="flex justify-end">
            <button type="button" onClick={() => setP(EMPTY)} className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800">
              <RotateCcw className="h-3.5 w-3.5" /> Reset filters
            </button>
          </div>
        </form>
      </Card>

      {err && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{err}</div>}

      {rows && (
        <Card title={`${rows.length} result(s)`} subtitle={`Search mode: ${p.mode}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4">Invoice</th>
                  <th className="px-3 py-2.5">Supplier</th>
                  <th className="px-3 py-2.5">Customer</th>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Total</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="py-2.5 pl-3">Match</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80">
                    <td className="py-3 pr-4">
                      <Link className="font-semibold text-indigo-700 hover:underline" href={`/documents/${r.document_id}`}>{r.invoice_number ?? r.filename}</Link>
                      <div className="text-xs text-slate-400">{r.filename}</div>
                    </td>
                    <td className="px-3 py-3 text-slate-800">{r.supplier_name || '—'}</td>
                    <td className="px-3 py-3 text-slate-600">{r.customer_name || '—'}</td>
                    <td className="px-3 py-3 text-xs text-slate-500 tabular-nums">{r.invoice_date || '—'}</td>
                    <td className="px-3 py-3 font-medium tabular-nums text-slate-900">{fmt(r.total, r.currency)}</td>
                    <td className="px-3 py-3"><Badge status={r.status} /></td>
                    <td className="py-3 pl-3">
                      <div className="flex items-center gap-1.5">
                        {r.match.keyword && <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">keyword</span>}
                        {r.match.semantic && <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-700">semantic</span>}
                        <span className="text-xs text-slate-400 tabular-nums">{r.score}</span>
                      </div>
                    </td>
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={7} className="py-10 text-center text-slate-500">No matching invoices found.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
