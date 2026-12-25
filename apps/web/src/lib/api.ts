export type Doc = {
  id: string; filename: string; status: string; progress: number; page_count: number | null; size_bytes: number;
  error: string | null; attempts: number; created_at: string; updated_at: string; invoice_count: number; error_count: number;
};
export type Issue = { id?: number; code: string; severity: 'error' | 'warning'; field: string | null; message: string };
export type LineItem = { id?: number; position?: number; description: string | null; quantity: number | null; unit_price: number | null; amount: number | null };
export type Invoice = {
  id: string; document_id: string; invoice_number: string | null; invoice_date: string | null; supplier_name: string | null;
  customer_name: string | null; subtotal: number | null; tax: number | null; total: number | null; currency: string | null;
  status: string; document_type?: string; summary?: string | null; confidence: Record<string, number> | null; line_items: LineItem[]; issues: Issue[];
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
  queued: 'bg-[#f4f4f5] text-[#525252] ring-1 ring-[#171717]/8',
  processing: 'bg-[#eff6ff] text-[#1d4ed8] ring-1 ring-[#1d4ed8]/20',
  completed: 'bg-[#f0fdf4] text-[#15803d] ring-1 ring-[#16a34a]/20',
  needs_review: 'bg-[#fffbeb] text-[#b45309] ring-1 ring-[#d97706]/25',
  failed: 'bg-[#fef2f2] text-[#b91c1c] ring-1 ring-[#dc2626]/20',
  ok: 'bg-[#f0fdf4] text-[#15803d] ring-1 ring-[#16a34a]/20',
  corrected: 'bg-[#eff6ff] text-[#1d4ed8] ring-1 ring-[#1d4ed8]/20',
};

export const STATUS_DOT: Record<string, string> = {
  queued: 'bg-[#737373]',
  processing: 'bg-[#1d4ed8]',
  completed: 'bg-[#16a34a]',
  needs_review: 'bg-[#d97706]',
  failed: 'bg-[#dc2626]',
  ok: 'bg-[#16a34a]',
  corrected: 'bg-[#1d4ed8]',
};

export const fmt = (n: number | null | undefined, cur?: string | null) =>
  n == null ? '—' : `${cur ? cur + ' ' : ''}${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const fmtBytes = (b: number | null | undefined) => {
  if (!b) return '—';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
};
