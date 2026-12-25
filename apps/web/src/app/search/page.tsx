'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Search as SearchIcon, RotateCcw } from 'lucide-react';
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

  const inp = 'h-9 w-full rounded-lg border border-[#171717]/10 bg-white px-3 text-[14px] text-[#171717] placeholder:text-[#737373] focus:border-[#1d4ed8] focus:outline-none';

  return (
    <>
      <div>
        <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#171717]">Search</h1>
        <p className="mt-1 text-[14px] text-[#525252]">Keyword filtering and vector semantic search across processed documents</p>
      </div>

      <Card>
        <form onSubmit={run} className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#737373]" strokeWidth={1.5} />
              <input
                id="search-q"
                name="q"
                value={p.q}
                onChange={set('q')}
                placeholder="Search by number, supplier, item, or meaning"
                className="h-9 w-full rounded-lg border border-[#171717]/10 bg-white pl-9 pr-3 text-[14px] text-[#171717] placeholder:text-[#737373] focus:border-[#1d4ed8] focus:outline-none"
              />
            </div>

            <div className="inline-flex h-9 rounded-lg border border-[#171717]/8 bg-[#f4f4f5] p-0.5">
              {(['hybrid', 'keyword', 'semantic'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setP({ ...p, mode: m })}
                  className={`rounded-md px-3 text-[13px] font-medium capitalize transition-colors duration-150 ${
                    p.mode === m ? 'bg-white text-[#171717] shadow-[0_1px_2px_rgba(0,0,0,0.05)]' : 'text-[#525252] hover:text-[#171717]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <button disabled={busy} className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#171717] px-4 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[#262626] active:scale-[0.98] disabled:opacity-50">
              <SearchIcon className="h-4 w-4" strokeWidth={1.5} /> {busy ? 'Searching' : 'Search'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-[#171717]/8 pt-4 md:grid-cols-4">
            <label htmlFor="f-supplier" className="text-[12px] text-[#525252]">Supplier
              <input id="f-supplier" name="supplier" placeholder="Supplier name" value={p.supplier} onChange={set('supplier')} className={`mt-1 ${inp}`} />
            </label>
            <label htmlFor="f-customer" className="text-[12px] text-[#525252]">Customer
              <input id="f-customer" name="customer" placeholder="Customer name" value={p.customer} onChange={set('customer')} className={`mt-1 ${inp}`} />
            </label>
            <label htmlFor="f-status" className="text-[12px] text-[#525252]">Status
              <select id="f-status" name="status" value={p.status} onChange={set('status')} className={`mt-1 ${inp}`}>
                <option value="">Any status</option><option value="ok">Ok</option><option value="needs_review">Needs review</option><option value="corrected">Corrected</option>
              </select>
            </label>
            <label htmlFor="f-currency" className="text-[12px] text-[#525252]">Currency
              <input id="f-currency" name="currency" placeholder="USD / EUR / BDT" value={p.currency} onChange={set('currency')} className={`mt-1 ${inp}`} />
            </label>
            <label htmlFor="f-from" className="text-[12px] text-[#525252]">Date from
              <input id="f-from" name="dateFrom" type="date" value={p.dateFrom} onChange={set('dateFrom')} className={`mt-1 ${inp}`} />
            </label>
            <label htmlFor="f-to" className="text-[12px] text-[#525252]">Date to
              <input id="f-to" name="dateTo" type="date" value={p.dateTo} onChange={set('dateTo')} className={`mt-1 ${inp}`} />
            </label>
            <label htmlFor="f-min" className="text-[12px] text-[#525252]">Min total
              <input id="f-min" name="minTotal" type="number" placeholder="0.00" value={p.minTotal} onChange={set('minTotal')} className={`mt-1 ${inp}`} />
            </label>
            <label htmlFor="f-max" className="text-[12px] text-[#525252]">Max total
              <input id="f-max" name="maxTotal" type="number" placeholder="100000" value={p.maxTotal} onChange={set('maxTotal')} className={`mt-1 ${inp}`} />
            </label>
          </div>

          <div className="flex justify-end">
            <button type="button" onClick={() => setP(EMPTY)} className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#737373] transition-colors duration-150 hover:text-[#171717]">
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} /> Reset filters
            </button>
          </div>
        </form>
      </Card>

      {err && <div className="rounded-xl border border-[#dc2626]/20 bg-[#fef2f2] p-3 text-[13px] text-[#b91c1c]">{err}</div>}

      {rows && (
        <Card title={`${rows.length} result(s)`} subtitle={`Mode: ${p.mode}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <thead className="border-b border-[#171717]/8 text-[12px] font-medium text-[#737373]">
                <tr>
                  <th className="py-2.5 pr-4 font-medium">Record</th>
                  <th className="px-3 py-2.5 font-medium">Supplier</th>
                  <th className="px-3 py-2.5 font-medium">Customer</th>
                  <th className="px-3 py-2.5 font-medium">Date</th>
                  <th className="px-3 py-2.5 text-right font-medium">Total</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="py-2.5 pl-3 text-right font-medium">Match</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171717]/6">
                {rows.map((r) => (
                  <tr key={r.id} className="transition-colors duration-150 hover:bg-[#f4f4f5]/50">
                    <td className="py-3 pr-4">
                      <Link className="font-medium text-[#171717] hover:text-[#1d4ed8]" href={`/documents/${r.document_id}`}>{r.invoice_number ?? r.filename}</Link>
                      <div className="font-mono text-[12px] text-[#737373]">{r.filename}</div>
                    </td>
                    <td className="px-3 py-3 text-[#171717]">{r.supplier_name || '—'}</td>
                    <td className="px-3 py-3 text-[#525252]">{r.customer_name || '—'}</td>
                    <td className="px-3 py-3 font-mono text-[12px] tabular-nums text-[#737373]">{r.invoice_date || '—'}</td>
                    <td className="px-3 py-3 text-right font-mono text-[13px] font-medium tabular-nums text-[#171717]">{fmt(r.total, r.currency)}</td>
                    <td className="px-3 py-3"><Badge status={r.status} /></td>
                    <td className="py-3 pl-3 text-right font-mono text-[12px] text-[#737373] tabular-nums">
                      {r.match.keyword && 'keyword '}{r.match.semantic && 'semantic '}({r.score})
                    </td>
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={7} className="py-10 text-center text-[14px] text-[#737373]">No matching documents found</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
