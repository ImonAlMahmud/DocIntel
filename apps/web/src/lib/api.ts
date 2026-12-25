export type Doc = {
  id: string; filename: string; status: string; progress: number; page_count: number | null; size_bytes: number;
  error: string | null; attempts: number; created_at: string; updated_at: string; invoice_count: number; error_count: number;
};
export type Issue = { id?: number; code: string; severity: 'error' | 'warning'; field: string | null; message: string };
export type LineItem = { id?: number; position?: number; description: string | null; quantity: number | null; unit_price: number | null; amount: number | null };
export type Invoice = {
  id: string; document_id: string; invoice_number: string | null; invoice_date: string | null; supplier_name: string | null;
  customer_name: string | null; subtotal: number | null; tax: number | null; total: number | null; currency: string | null;
  status: string; confidence: Record<string, number> | null; line_items: LineItem[]; issues: Issue[];
};

const B = '/backend';

async function j<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = res.statusText;
    try { const b = await res.json(); msg = Array.isArray(b.message) ? b.message.join(', ') : b.message || msg; } catch {}
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  docs: (q = '', status = '') => fetch(`${B}/api/v1/documents?q=${encodeURIComponent(q)}&status=${status}`, { cache: 'no-store' }).then((r) => j<Doc[]>(r)),
  doc: (id: string) => fetch(`${B}/api/v1/documents/${id}`, { cache: 'no-store' }).then((r) => j<any>(r)),
  result: (id: string) => fetch(`${B}/api/v1/documents/${id}/result`, { cache: 'no-store' }).then((r) => j<{ document: any; invoices: Invoice[] }>(r)),
  text: (id: string) => fetch(`${B}/api/v1/documents/${id}/text`, { cache: 'no-store' }).then((r) => j<any[]>(r)),
  reprocess: (id: string) => fetch(`${B}/api/v1/documents/${id}/reprocess`, { method: 'POST' }).then((r) => j<any>(r)),
  reprocessFailed: () => fetch(`${B}/api/v1/documents/actions/reprocess-failed`, { method: 'POST' }).then((r) => j<any>(r)),
  remove: (id: string) => fetch(`${B}/api/v1/documents/${id}`, { method: 'DELETE' }).then((r) => j<any>(r)),
  correct: (id: string, body: any) =>
    fetch(`${B}/api/v1/invoices/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => j<any>(r)),
  search: (params: Record<string, string>) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
    return fetch(`${B}/api/v1/search?${qs}`, { cache: 'no-store' }).then((r) => j<{ count: number; results: any[] }>(r));
  },
  reconcile: (a: string, b: string) =>
    fetch(`${B}/api/v1/reconcile`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a, b }) }).then((r) => j<any>(r)),
  metrics: () => fetch(`${B}/api/v1/metrics`, { cache: 'no-store' }).then((r) => j<any>(r)),
  fileUrl: (id: string) => `${B}/api/v1/documents/${id}/file`,
  /** Upload with real byte-level progress. */
  upload(files: File[], onProgress: (pct: number) => void): Promise<{ documents: any[] }> {
    return new Promise((resolve, reject) => {
      const fd = new FormData();
      files.forEach((f) => fd.append('files', f));
      const x = new XMLHttpRequest();
      x.open('POST', `${B}/api/v1/documents`);
      x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
      x.onload = () => (x.status < 300 ? resolve(JSON.parse(x.responseText)) : reject(new Error(x.responseText || x.statusText)));
      x.onerror = () => reject(new Error('Network error'));
      x.send(fd);
    });
  },
};

export const STATUS_STYLE: Record<string, string> = {
  queued: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
  processing: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200',
  completed: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  needs_review: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  failed: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  ok: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  corrected: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200',
};

export const STATUS_DOT: Record<string, string> = {
  queued: 'bg-slate-400',
  processing: 'bg-sky-500 animate-pulse',
  completed: 'bg-emerald-500',
  needs_review: 'bg-amber-500',
  failed: 'bg-rose-500',
  ok: 'bg-emerald-500',
  corrected: 'bg-indigo-500',
};

export const fmt = (n: number | null | undefined, cur?: string | null) =>
  n == null ? '—' : `${cur ? cur + ' ' : ''}${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const fmtBytes = (b: number | null | undefined) => {
  if (!b) return '—';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
};
