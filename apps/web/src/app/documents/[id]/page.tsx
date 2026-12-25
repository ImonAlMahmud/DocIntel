'use client';
import Link from 'next/link';
import { use, useCallback, useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, ArrowLeft, ExternalLink, Plus, RefreshCw, Save, Trash2, X } from 'lucide-react';
import { api, fmt, fmtBytes, Invoice, LineItem } from '@/lib/api';
import { Badge, Card, ProgressBar } from '@/components/ui';

const FIELDS: [string, string, string][] = [
  ['invoice_number', 'Invoice number', 'text'],
  ['invoice_date', 'Date', 'date'],
  ['supplier_name', 'Supplier', 'text'],
  ['customer_name', 'Customer', 'text'],
  ['subtotal', 'Subtotal', 'number'],
  ['tax', 'Tax', 'number'],
  ['total', 'Total', 'number'],
  ['currency', 'Currency', 'text'],
];

function InvoiceEditor({ inv, onSaved }: { inv: Invoice; onSaved: () => void }) {
  const [f, setF] = useState<Record<string, any>>({});
  const [items, setItems] = useState<LineItem[]>(inv.line_items);
  const [itemsDirty, setItemsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const val = (k: string) => (k in f ? f[k] : (inv as any)[k] ?? '');
  const dirty = Object.keys(f).length > 0 || itemsDirty;
  const issueFor = (k: string) => inv.issues.filter((i) => i.field === k || i.field?.split(',').includes(k));

  async function save() {
    setSaving(true); setMsg('');
    try {
      const r = await api.correct(inv.id, { fields: f, ...(itemsDirty ? { line_items: items } : {}) });
      setMsg(r.validation?.pending ? 'Saved, re-validation pending' : `Saved (${r.validation?.status})`);
      setF({}); setItemsDirty(false); onSaved();
    } catch (e: any) { setMsg('Error: ' + e.message); }
    setSaving(false);
  }

  const setItem = (i: number, k: keyof LineItem, v: string) => {
    setItems(items.map((it, n) => (n === i ? { ...it, [k]: k === 'description' ? v : v === '' ? null : Number(v) } : it)));
    setItemsDirty(true);
  };

  const lineSum = items.reduce((s, i) => s + (i.amount ?? 0), 0);
  const docType = (inv.document_type || 'invoice').toLowerCase();
  const typeLabel = docType === 'invoice' ? 'Invoice' : docType === 'receipt' ? 'Receipt' : docType === 'payroll' ? 'Payroll / Payment sheet' : docType === 'ledger' ? 'Ledger / Table' : 'Document';

  return (
    <Card
      title={inv.invoice_number ? `${typeLabel} ${inv.invoice_number}` : `${typeLabel} record`}
      subtitle={inv.summary || 'Edit fields and save to re-run validation'}
      right={<Badge status={inv.status} />}
    >
      {inv.issues.length > 0 && (
        <ul className="mb-4 space-y-2">
          {inv.issues.map((i, n) => (
            <li
              key={n}
              className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-[13px] ${
                i.severity === 'error'
                  ? 'border-[#dc2626]/20 bg-[#fef2f2] text-[#b91c1c]'
                  : 'border-[#d97706]/25 bg-[#fffbeb] text-[#b45309]'
              }`}
            >
              {i.severity === 'error'
                ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />}
              <div><span className="font-mono text-[12px] font-medium">{i.code}</span> · {i.message}</div>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FIELDS.map(([k, label, type]) => {
          const bad = issueFor(k).some((i) => i.severity === 'error');
          const conf = inv.confidence?.[k];
          const inputId = `${inv.id}-${k}`;
          return (
            <label key={k} htmlFor={inputId} className="block text-[12px] text-[#525252]">
              <div className="flex items-center justify-between">
                <span>{label}</span>
                {conf != null && (inv as any)[k] != null && (
                  <span className={`font-mono text-[11px] tabular-nums ${conf < 0.6 ? 'text-[#b45309]' : 'text-[#737373]'}`}>
                    {Math.round(conf * 100)}%
                  </span>
                )}
              </div>
              <input
                id={inputId}
                name={k}
                type={type}
                step="0.01"
                value={val(k)}
                placeholder={(inv as any)[k] == null ? '—' : ''}
                onChange={(e) => setF({ ...f, [k]: e.target.value })}
                className={`mt-1 h-9 w-full rounded-lg border px-2.5 text-[14px] text-[#171717] transition-colors duration-150 focus:border-[#1d4ed8] focus:outline-none ${
                  bad ? 'border-[#dc2626]/40 bg-[#fef2f2]' : k in f ? 'border-[#1d4ed8] bg-[#eff6ff]/30' : 'border-[#171717]/10 bg-white'
                }`}
              />
            </label>
          );
        })}
      </div>

      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-[13px] font-medium text-[#171717]">Line items</h3>
          <span className="font-mono text-[12px] text-[#737373] tabular-nums">
            Sum <span className="font-medium text-[#171717]">{fmt(lineSum, val('currency'))}</span>
          </span>
        </div>
        <div className="overflow-x-auto rounded-lg border border-[#171717]/8">
          <table className="w-full text-[13px]">
            <thead className="border-b border-[#171717]/8 bg-[#fafafa] text-left text-[12px] font-medium text-[#737373]">
              <tr>
                <th className="px-3 py-2 font-medium">Description</th>
                <th className="w-24 px-2 py-2 font-medium">Qty</th>
                <th className="w-28 px-2 py-2 font-medium">Unit price</th>
                <th className="w-28 px-2 py-2 font-medium">Amount</th>
                <th className="w-10 px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#171717]/6">
              {items.map((it, i) => (
                <tr key={i}>
                  <td className="p-1.5">
                    <input aria-label={`Line ${i + 1} description`} value={it.description ?? ''} onChange={(e) => setItem(i, 'description', e.target.value)} className="h-8 w-full rounded-md border border-[#171717]/10 px-2 text-[13px] text-[#171717] focus:border-[#1d4ed8] focus:outline-none" />
                  </td>
                  {(['quantity', 'unit_price', 'amount'] as const).map((k) => (
                    <td key={k} className="p-1.5">
                      <input aria-label={`Line ${i + 1} ${k}`} type="number" step="0.01" value={it[k] ?? ''} onChange={(e) => setItem(i, k, e.target.value)} className="h-8 w-full rounded-md border border-[#171717]/10 px-2 font-mono text-[13px] tabular-nums text-[#171717] focus:border-[#1d4ed8] focus:outline-none" />
                    </td>
                  ))}
                  <td className="p-1.5 text-center">
                    <button title="Remove row" onClick={() => { setItems(items.filter((_, n) => n !== i)); setItemsDirty(true); }} className="rounded-md p-1 text-[#737373] transition-colors duration-150 hover:bg-[#fef2f2] hover:text-[#b91c1c]">
                      <X className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                  </td>
                </tr>
              ))}
              {!items.length && (
                <tr><td colSpan={5} className="py-4 text-center text-[13px] text-[#737373]">No line items</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#171717]/8 pt-3">
        <button
          onClick={() => { setItems([...items, { description: '', quantity: null, unit_price: null, amount: null }]); setItemsDirty(true); }}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#171717]/8 bg-[#f4f4f5] px-3 text-[13px] font-medium text-[#171717] transition-colors duration-150 hover:bg-[#e4e4e7]/60"
        >
          <Plus className="h-4 w-4" strokeWidth={1.5} /> Add row
        </button>

        <div className="flex items-center gap-3">
          {msg && <span className="text-[13px] text-[#1d4ed8]">{msg}</span>}
          <button
            disabled={!dirty || saving}
            onClick={save}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#171717] px-4 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[#262626] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Save className="h-4 w-4" strokeWidth={1.5} /> {saving ? 'Saving' : 'Save correction'}
          </button>
        </div>
      </div>
    </Card>
  );
}

function SheetViewer({ pages }: { pages: any[] }) {
  const [tab, setTab] = useState(0);
  const sheets = pages.map((p) => {
    const lines = String(p.text || '').split('\n').filter(Boolean);
    const m = lines[0]?.match(/^\[Sheet:\s*(.+)\]$/);
    const name = m ? m[1] : `Sheet ${p.page_no}`;
    const rows = (m ? lines.slice(1) : lines).map((l) => l.split(' | ').map((c) => c.trim()));
    return { name, rows };
  });
  const cur = sheets[tab] || sheets[0];
  if (!cur) return null;
  const maxCols = Math.max(1, ...cur.rows.map((r) => r.length));
  const headerIdx = cur.rows.findIndex((r) => r.filter(Boolean).length > 1);

  return (
    <Card
      title="Spreadsheet data"
      subtitle={`${sheets.length} sheet(s) parsed`}
      right={
        sheets.length > 1 && (
          <div className="flex flex-wrap gap-1 rounded-lg border border-[#171717]/8 bg-[#f4f4f5] p-0.5">
            {sheets.map((s, i) => (
              <button
                key={s.name + i}
                onClick={() => setTab(i)}
                className={`rounded-md px-3 py-1 text-[12px] font-medium transition-colors duration-150 ${
                  tab === i ? 'bg-white text-[#171717] shadow-[0_1px_2px_rgba(0,0,0,0.05)]' : 'text-[#525252] hover:text-[#171717]'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
        )
      }
    >
      <div className="overflow-x-auto rounded-lg border border-[#171717]/8">
        <table className="w-full border-collapse text-left text-[13px]">
          <tbody>
            {cur.rows.map((r, ri) => {
              const isHeader = ri === headerIdx;
              return (
                <tr key={ri} className={isHeader ? 'bg-[#f4f4f5] font-medium text-[#171717]' : 'border-t border-[#171717]/6 hover:bg-[#fafafa]'}>
                  <td className="w-10 border-r border-[#171717]/8 bg-[#fafafa] px-2 py-1.5 text-center font-mono text-[11px] text-[#737373] tabular-nums">{ri + 1}</td>
                  {Array.from({ length: maxCols }).map((_, ci) => (
                    <td key={ci} className="whitespace-nowrap border-r border-[#171717]/6 px-3 py-1.5 text-[#171717] last:border-r-0">
                      {r[ci] || ''}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export default function DocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [doc, setDoc] = useState<any>(null);
  const [res, setRes] = useState<{ invoices: Invoice[] } | null>(null);
  const [pages, setPages] = useState<any[] | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const d = await api.doc(id);
      setDoc(d);
      if (!['queued', 'processing'].includes(d.status)) {
        setRes(await api.result(id));
        if (/\.(xlsx?|csv)$/i.test(d.filename)) setPages(await api.text(id));
      }
    } catch (e: any) { setErr(e.message); }
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(() => { if (!doc || ['queued', 'processing'].includes(doc.status)) load(); }, 1500);
    return () => clearInterval(t);
  }, [load, doc?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <div className="rounded-xl border border-[#dc2626]/20 bg-[#fef2f2] p-4 text-[14px] text-[#b91c1c]">{err}</div>;
  if (!doc) return <div className="py-12 text-center text-[14px] text-[#737373]">Loading document</div>;

  const isImg = /\.(png|jpe?g)$/i.test(doc.filename);
  const isPdf = /\.pdf$/i.test(doc.filename);
  const isSheet = /\.(xlsx?|csv)$/i.test(doc.filename);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#171717]/8 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#171717]/8 bg-[#f4f4f5] px-3 text-[13px] font-medium text-[#171717] transition-colors duration-150 hover:bg-[#e4e4e7]/60">
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-[18px] font-medium text-[#171717]">{doc.filename}</h1>
              <Badge status={doc.status} />
            </div>
            <div className="mt-0.5 flex items-center gap-2 font-mono text-[12px] text-[#737373]">
              <span>{fmtBytes(doc.size_bytes)}</span>
              {doc.page_count != null && <span>· {doc.page_count} page(s)</span>}
              <span>· Attempts {doc.attempts}</span>
            </div>
          </div>
          <div className="ml-2"><ProgressBar value={doc.progress} status={doc.status} /></div>
        </div>

        <div className="flex items-center gap-2 text-[13px] font-medium">
          <a href={api.fileUrl(id)} target="_blank" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#171717]/8 bg-white px-3 text-[#171717] transition-colors duration-150 hover:bg-[#f4f4f5]">
            <ExternalLink className="h-4 w-4 text-[#525252]" strokeWidth={1.5} /> Open original
          </a>
          <button onClick={() => api.reprocess(id).then(load)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#171717]/8 bg-white px-3 text-[#171717] transition-colors duration-150 hover:bg-[#f4f4f5]">
            <RefreshCw className="h-4 w-4 text-[#525252]" strokeWidth={1.5} /> Reprocess
          </button>
          <button
            onClick={() => confirm('Delete this document?') && api.remove(id).then(() => (location.href = '/'))}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#dc2626]/20 bg-[#fef2f2] px-3 text-[#b91c1c] transition-colors duration-150 hover:bg-[#fee2e2]"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.5} /> Delete
          </button>
        </div>
      </div>

      {doc.error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#dc2626]/20 bg-[#fef2f2] p-4 text-[14px] text-[#b91c1c]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
          <div>Processing failed: {doc.error}</div>
        </div>
      )}

      {isSheet && pages && pages.length > 0 && <SheetViewer pages={pages} />}

      <div className={`grid gap-6 ${isImg || isPdf ? 'lg:grid-cols-12' : ''}`}>
        {(isImg || isPdf) && (
          <div className="lg:col-span-5">
            <Card title="Original document" className="sticky top-20">
              {isImg ? (
                <img src={api.fileUrl(id)} alt="original" className="max-h-[720px] w-full rounded-lg border border-[#171717]/8 bg-[#fafafa] object-contain" />
              ) : (
                <iframe src={api.fileUrl(id)} title="PDF Preview" className="h-[720px] w-full rounded-lg border border-[#171717]/8 bg-[#fafafa]" />
              )}
            </Card>
          </div>
        )}
        <div className={`space-y-4 ${isImg || isPdf ? 'lg:col-span-7' : ''}`}>
          {res?.invoices.map((inv) => <InvoiceEditor key={inv.id + inv.status + inv.issues.length} inv={inv} onSaved={load} />)}
          {res && !res.invoices.length && !doc.error && (
            <Card><p className="py-6 text-center text-[14px] text-[#737373]">No structured records were extracted from this document</p></Card>
          )}
        </div>
      </div>

      <Card title="Processing history" subtitle="Stage execution log">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <tbody className="divide-y divide-[#171717]/6">
              {doc.history.map((h: any, i: number) => (
                <tr key={i}>
                  <td className="w-28 py-2 font-mono text-[12px] text-[#737373] tabular-nums">{new Date(h.at).toLocaleTimeString()}</td>
                  <td className="w-28 py-2 font-medium capitalize text-[#171717]">{h.stage}</td>
                  <td className="w-32 py-2"><Badge status={h.status === 'warning' ? 'needs_review' : h.status} /></td>
                  <td className="w-24 py-2 font-mono text-[12px] text-[#737373] tabular-nums">{h.duration_ms != null ? `${h.duration_ms} ms` : ''}</td>
                  <td className="py-2 text-[#525252]">{h.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card
        title="Extracted raw text"
        subtitle="Per-page text and OCR confidence"
        right={
          <button className="h-8 rounded-lg border border-[#171717]/8 bg-[#f4f4f5] px-3 text-[13px] font-medium text-[#171717] transition-colors duration-150 hover:bg-[#e4e4e7]/60" onClick={() => api.text(id).then(setPages)}>
            {pages ? 'Reload text' : 'Load pages'}
          </button>
        }
      >
        {pages ? (
          <div className="space-y-2">
            {pages.map((p) => (
              <details key={p.page_no} className="rounded-lg border border-[#171717]/8 bg-[#fafafa] p-3">
                <summary className="cursor-pointer font-mono text-[12px] font-medium text-[#171717]">
                  Page {p.page_no} · {p.method}
                  {p.ocr_confidence != null && p.method === 'ocr' ? ` · OCR ${(p.ocr_confidence * 100).toFixed(0)}%` : ''}
                </summary>
                <pre className="mt-2 max-h-72 overflow-auto rounded-md border border-[#171717]/8 bg-white p-3 font-mono text-[12px] text-[#171717]">{p.text}</pre>
              </details>
            ))}
          </div>
        ) : (
          <p className="text-[13px] text-[#737373]">Click Load pages to inspect raw OCR or digital text</p>
        )}
      </Card>
    </>
  );
}
