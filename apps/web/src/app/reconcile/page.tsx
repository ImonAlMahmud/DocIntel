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
        <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#171717]">Cross-verify</h1>
        <p className="mt-1 text-[14px] text-[#525252]">Compare records across two documents (PDF to PDF or PDF to Excel) matched by invoice number</p>
      </div>

      <Card title="Compare documents">
        <div className="flex flex-col items-stretch gap-3 md:flex-row md:items-end">
          <label htmlFor="doc-a" className="flex-1 text-[12px] text-[#525252]">
            Document A
            <select id="doc-a" name="docA" value={a} onChange={(e) => setA(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-[#171717]/10 bg-white px-3 text-[14px] text-[#171717] focus:border-[#1d4ed8] focus:outline-none">
              <option value="">Select first document</option>
              {usable.map((d) => <option key={d.id} value={d.id}>{d.filename} ({d.invoice_count})</option>)}
            </select>
          </label>

          <button
            type="button"
            title="Swap documents"
            onClick={() => { const t = a; setA(b); setB(t); }}
            className="flex h-9 w-9 shrink-0 items-center justify-center self-center rounded-lg border border-[#171717]/8 bg-[#f4f4f5] text-[#525252] transition-colors duration-150 hover:text-[#171717] md:mb-0"
          >
            <ArrowLeftRight className="h-4 w-4" strokeWidth={1.5} />
          </button>

          <label htmlFor="doc-b" className="flex-1 text-[12px] text-[#525252]">
            Document B
            <select id="doc-b" name="docB" value={b} onChange={(e) => setB(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-[#171717]/10 bg-white px-3 text-[14px] text-[#171717] focus:border-[#1d4ed8] focus:outline-none">
              <option value="">Select second document</option>
              {usable.map((d) => <option key={d.id} value={d.id}>{d.filename} ({d.invoice_count})</option>)}
            </select>
          </label>

          <button
            disabled={!a || !b || a === b || busy}
            onClick={compare}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#171717] px-4 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[#262626] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <GitCompareArrows className="h-4 w-4" strokeWidth={1.5} /> {busy ? 'Comparing' : 'Compare'}
          </button>
        </div>
        {err && <p className="mt-3 text-[13px] text-[#b91c1c]">{err}</p>}
      </Card>

      {out && (
        <Card
          title="Results"
          right={
            <div className="flex items-center gap-3 font-mono text-[12px] text-[#525252]">
              <span>Total <b className="font-medium text-[#171717]">{out.summary?.total ?? out.results.length}</b></span>
              <span>Matched <b className="font-medium text-[#15803d]">{out.summary?.match ?? 0}</b></span>
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <thead className="border-b border-[#171717]/8 text-[12px] font-medium text-[#737373]">
                <tr><th className="py-2.5 font-medium">Invoice number</th><th className="px-3 py-2.5 font-medium">Status</th><th className="py-2.5 font-medium">Differences</th></tr>
              </thead>
              <tbody className="divide-y divide-[#171717]/6">
                {out.results.map((r: any, i: number) => (
                  <tr key={i} className="hover:bg-[#f4f4f5]/50">
                    <td className="py-3 font-mono text-[13px] font-medium text-[#171717]">{r.invoice_number || '—'}</td>
                    <td className="px-3 py-3">
                      <Badge status={r.status === 'match' ? 'ok' : r.status === 'mismatch' ? 'failed' : 'needs_review'} />
                    </td>
                    <td className="py-3 text-[13px]">
                      {r.differences.length ? (
                        <div className="flex flex-wrap gap-2">
                          {r.differences.map((d: any) => (
                            <span key={d.field} className="rounded-md bg-[#fef2f2] px-2 py-0.5 font-mono text-[12px] text-[#b91c1c]">
                              {d.field}: {String(d.a)} ≠ {String(d.b)}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[#737373]">{r.status === 'match' ? 'All fields match' : r.status.replace('_', ' ')}</span>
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
