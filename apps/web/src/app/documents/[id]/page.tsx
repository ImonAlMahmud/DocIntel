'use client';
import Link from 'next/link';
import { use, useCallback, useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, ArrowLeft, ExternalLink, Plus, RefreshCw, Save, Trash2, X } from 'lucide-react';
import { api, fmt, fmtBytes, Invoice, LineItem } from '@/lib/api';
import { Badge, Card, ProgressBar } from '@/components/ui';

const FIELDS: [string, string, string][] = [
  ['invoice_number', 'Invoice number', 'text'],
  ['invoice_date', 'Invoice date', 'date'],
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
      setMsg(r.validation?.pending ? 'Saved — re-validation pending' : `Saved — status: ${r.validation?.status}`);
      setF({}); setItemsDirty(false); onSaved();
    } catch (e: any) { setMsg('Error: ' + e.message); }
    setSaving(false);
  }

  const setItem = (i: number, k: keyof LineItem, v: string) => {
    setItems(items.map((it, n) => (n === i ? { ...it, [k]: k === 'description' ? v : v === '' ? null : Number(v) } : it)));
    setItemsDirty(true);
  };

  const lineSum = items.reduce((s, i) => s + (i.amount ?? 0), 0);

  return (
    <Card
      title={`Invoice ${inv.invoice_number ?? '(no number)'}`}
      subtitle="Inspect and edit extracted fields; saving automatically re-runs validation"
      right={<Badge status={inv.status} />}
    >
      {inv.issues.length > 0 && (
        <ul className="mb-4 space-y-2">
          {inv.issues.map((i, n) => (
            <li
              key={n}
              className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                i.severity === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {i.severity === 'error' ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />}
              <div><span className="font-bold">{i.code}</span> — {i.message}</div>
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
            <label key={k} htmlFor={inputId} className="block text-xs font-medium text-slate-600">
              <div className="flex items-center justify-between">
                <span>{label}</span>
                {conf != null && (inv as any)[k] != null && (
                  <span className={`rounded px-1.5 py-0.2 text-[10px] font-semibold ${conf < 0.6 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>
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
                placeholder={(inv as any)[k] == null ? 'not found' : ''}
                onChange={(e) => setF({ ...f, [k]: e.target.value })}
                className={`mt-1 w-full rounded-lg border px-2.5 py-1.5 text-sm text-slate-900 transition-colors focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 ${
                  bad ? 'border-rose-300 bg-rose-50/70' : k in f ? 'border-indigo-400 bg-indigo-50/30' : 'border-slate-200 bg-white'
                }`}
              />
            </label>
          );
        })}
      </div>

      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-800">Line items</h3>
          <span className="text-xs text-slate-500 tabular-nums">Σ lines: <b className="text-slate-900">{fmt(lineSum, val('currency'))}</b></span>
        </div>
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-2.5 py-2">Description</th>
                <th className="w-24 px-2 py-2">Qty</th>
                <th className="w-28 px-2 py-2">Unit price</th>
                <th className="w-28 px-2 py-2">Amount</th>
                <th className="w-10 px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((it, i) => (
                <tr key={i}>
                  <td className="p-1.5">
                    <input aria-label={`Line ${i + 1} description`} value={it.description ?? ''} onChange={(e) => setItem(i, 'description', e.target.value)} className="w-full rounded border border-slate-200 px-2 py-1 text-sm focus:border-indigo-500 focus:outline-none" />
                  </td>
                  {(['quantity', 'unit_price', 'amount'] as const).map((k) => (
                    <td key={k} className="p-1.5">
                      <input aria-label={`Line ${i + 1} ${k}`} type="number" step="0.01" value={it[k] ?? ''} onChange={(e) => setItem(i, k, e.target.value)} className="w-full rounded border border-slate-200 px-2 py-1 text-sm tabular-nums focus:border-indigo-500 focus:outline-none" />
                    </td>
                  ))}
                  <td className="p-1.5 text-center">
                    <button title="Remove row" onClick={() => { setItems(items.filter((_, n) => n !== i)); setItemsDirty(true); }} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                      <X className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {!items.length && (
                <tr><td colSpan={5} className="py-4 text-center text-xs text-slate-400">No line items</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <button
          onClick={() => { setItems([...items, { description: '', quantity: null, unit_price: null, amount: null }]); setItemsDirty(true); }}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Plus className="h-3.5 w-3.5" /> Add row
        </button>

        <div className="flex items-center gap-3">
          {msg && <span className="text-xs font-medium text-indigo-700">{msg}</span>}
          <button
            disabled={!dirty || saving}
            onClick={save}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save correction'}
          </button>
        </div>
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
      if (!['queued', 'processing'].includes(d.status)) setRes(await api.result(id));
    } catch (e: any) { setErr(e.message); }
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(() => { if (!doc || ['queued', 'processing'].includes(doc.status)) load(); }, 1500);
    return () => clearInterval(t);
  }, [load, doc?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{err}</div>;
  if (!doc) return <div className="py-12 text-center text-sm text-slate-500">Loading document…</div>;

  const isImg = /\.(png|jpe?g)$/i.test(doc.filename);
  const isPdf = /\.pdf$/i.test(doc.filename);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50">
            <ArrowLeft className="h-3.5 w-3.5" /> Documents
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-lg font-bold text-slate-900">{doc.filename}</h1>
              <Badge status={doc.status} />
            </div>
            <div className="mt-0.5 flex items-center gap-3 text-xs text-slate-500">
              <span>{fmtBytes(doc.size_bytes)}</span>
              {doc.page_count != null && <span>· {doc.page_count} page(s)</span>}
              <span>· Attempts: {doc.attempts}</span>
            </div>
          </div>
          <div className="ml-2"><ProgressBar value={doc.progress} status={doc.status} /></div>
        </div>

        <div className="flex items-center gap-2 text-xs font-medium">
          <a href={api.fileUrl(id)} target="_blank" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-50">
            <ExternalLink className="h-3.5 w-3.5" /> Open original
          </a>
          <button onClick={() => api.reprocess(id).then(load)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-50">
            <RefreshCw className="h-3.5 w-3.5" /> Reprocess
          </button>
          <button
            onClick={() => confirm('Delete this document?') && api.remove(id).then(() => (location.href = '/'))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-rose-700 hover:bg-rose-100"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </button>
        </div>
      </div>

      {doc.error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div><b>Processing failed:</b> {doc.error}</div>
        </div>
      )}

      <div className={`grid gap-5 ${isImg || isPdf ? 'lg:grid-cols-12' : ''}`}>
        {(isImg || isPdf) && (
          <div className="lg:col-span-5">
            <Card title="Original Document" className="sticky top-20">
              {isImg ? (
                <img src={api.fileUrl(id)} alt="original" className="max-h-[720px] w-full rounded-lg border border-slate-100 bg-slate-50 object-contain" />
              ) : (
                <iframe src={api.fileUrl(id)} title="PDF Preview" className="h-[720px] w-full rounded-lg border border-slate-200 bg-slate-50" />
              )}
            </Card>
          </div>
        )}
        <div className={`space-y-4 ${isImg || isPdf ? 'lg:col-span-7' : ''}`}>
          {res?.invoices.map((inv) => <InvoiceEditor key={inv.id + inv.status + inv.issues.length} inv={inv} onSaved={load} />)}
          {res && !res.invoices.length && !doc.error && (
            <Card><p className="py-6 text-center text-sm text-slate-500">No invoices were extracted from this document.</p></Card>
          )}
        </div>
      </div>

      <Card title="Processing History" subtitle="Stage-by-stage execution log">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {doc.history.map((h: any, i: number) => (
                <tr key={i}>
                  <td className="w-28 py-2 text-xs text-slate-400 tabular-nums">{new Date(h.at).toLocaleTimeString()}</td>
                  <td className="w-28 py-2 font-semibold capitalize text-slate-800">{h.stage}</td>
                  <td className="w-32 py-2"><Badge status={h.status === 'warning' ? 'needs_review' : h.status} /></td>
                  <td className="w-24 py-2 text-xs text-slate-500 tabular-nums">{h.duration_ms != null ? `${h.duration_ms} ms` : ''}</td>
                  <td className="py-2 text-xs text-slate-600">{h.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card
        title="Extracted Raw Text"
        subtitle="Per-page text and OCR confidence scores"
        right={
          <button className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50" onClick={() => api.text(id).then(setPages)}>
            {pages ? 'Reload text' : 'Load extracted pages'}
          </button>
        }
      >
        {pages ? (
          <div className="space-y-2">
            {pages.map((p) => (
              <details key={p.page_no} className="rounded-lg border border-slate-200 bg-slate-50/50 p-3">
                <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                  Page {p.page_no} · <span className="uppercase text-indigo-600">{p.method}</span>
                  {p.ocr_confidence != null && p.method === 'ocr' ? ` · OCR ${(p.ocr_confidence * 100).toFixed(0)}%` : ''}
                </summary>
                <pre className="mt-2 max-h-72 overflow-auto rounded-md border border-slate-200 bg-white p-3 text-xs text-slate-800">{p.text}</pre>
              </details>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">Click &ldquo;Load extracted pages&rdquo; to inspect raw OCR/digital text.</p>
        )}
      </Card>
    </>
  );
}
