import {
  BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards,
} from '@nestjs/common';
import { ApiKeyGuard, Db, Jobs } from './services.js';

const HEADER_FIELDS: Record<string, 'text' | 'num' | 'date'> = {
  invoice_number: 'text', supplier_name: 'text', customer_name: 'text', currency: 'text',
  invoice_date: 'date', subtotal: 'num', tax: 'num', total: 'num',
};

@UseGuards(ApiKeyGuard)
@Controller('api/v1')
export class InvoicesController {
  constructor(private db: Db, private jobs: Jobs) {}

  @Get('invoices/:id')
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const inv = await this.db.one(`SELECT id,document_id,seq,invoice_number,invoice_date,supplier_name,customer_name,subtotal,tax,total,currency,confidence,status FROM invoices WHERE id=$1`, [id]);
    if (!inv) throw new NotFoundException('Invoice not found');
    inv.line_items = await this.db.query(`SELECT id,position,description,quantity,unit_price,amount FROM line_items WHERE invoice_id=$1 ORDER BY position`, [id]);
    inv.issues = await this.db.query(`SELECT code,severity,field,message FROM validation_issues WHERE invoice_id=$1`, [id]);
    inv.corrections = await this.db.query(`SELECT field,old_value,new_value,at FROM corrections WHERE invoice_id=$1 ORDER BY id DESC`, [id]);
    return inv;
  }

  /**
   * Manual correction. Body: { fields?: {invoice_number,...}, line_items?: [{description,quantity,unit_price,amount}] }
   * Every change is audited, then the invoice is re-validated by the worker.
   */
  @Patch('invoices/:id')
  async correct(@Param('id', ParseUUIDPipe) id: string, @Body() body: any) {
    const cur = await this.db.one(`SELECT * FROM invoices WHERE id=$1`, [id]);
    if (!cur) throw new NotFoundException('Invoice not found');
    const fields = body?.fields || {};
    const sets: string[] = [];
    const vals: any[] = [];
    for (const [k, v] of Object.entries(fields)) {
      const kind = HEADER_FIELDS[k];
      if (!kind) throw new BadRequestException(`Field '${k}' cannot be corrected`);
      let nv: any = v === '' || v === undefined ? null : v;
      if (nv !== null && kind === 'num') {
        nv = Number(nv);
        if (!Number.isFinite(nv)) throw new BadRequestException(`'${k}' must be a number`);
      }
      if (nv !== null && kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(String(nv))) throw new BadRequestException(`'${k}' must be YYYY-MM-DD`);
      if (nv !== null && k === 'currency') nv = String(nv).toUpperCase().slice(0, 3);
      const old = cur[k] instanceof Date ? cur[k].toISOString().slice(0, 10) : cur[k];
      if (String(old ?? '') === String(nv ?? '')) continue;
      vals.push(nv);
      sets.push(`${k}=$${vals.length}`);
      await this.db.query(`INSERT INTO corrections(invoice_id,field,old_value,new_value) VALUES ($1,$2,$3,$4)`, [id, k, old == null ? null : String(old), nv == null ? null : String(nv)]);
    }
    if (sets.length) await this.db.query(`UPDATE invoices SET ${sets.join(',')}, updated_at=now() WHERE id=$${vals.length + 1}`, [...vals, id]);

    if (Array.isArray(body?.line_items)) {
      const items = body.line_items.slice(0, 2000).map((i: any) => ({
        description: i.description ? String(i.description).slice(0, 500) : null,
        quantity: i.quantity === '' || i.quantity == null ? null : Number(i.quantity),
        unit_price: i.unit_price === '' || i.unit_price == null ? null : Number(i.unit_price),
        amount: i.amount === '' || i.amount == null ? null : Number(i.amount),
      }));
      if (items.some((i: any) => [i.quantity, i.unit_price, i.amount].some((n) => n !== null && !Number.isFinite(n)))) throw new BadRequestException('Line item numbers must be numeric');
      await this.db.query(`INSERT INTO corrections(invoice_id,field,old_value,new_value) VALUES ($1,'line_items',NULL,$2)`, [id, `${items.length} rows replaced`]);
      await this.db.query(`DELETE FROM line_items WHERE invoice_id=$1`, [id]);
      for (const [p, i] of items.entries()) {
        await this.db.query(`INSERT INTO line_items(invoice_id,position,description,quantity,unit_price,amount) VALUES ($1,$2,$3,$4,$5,$6)`, [id, p + 1, i.description, i.quantity, i.unit_price, i.amount]);
      }
    }
    // re-run validation in the worker; fall back to the stored state if the worker is slow
    let validation: any = null;
    try {
      validation = await this.jobs.call({ type: 'revalidate', invoiceId: id });
    } catch {
      validation = { pending: true };
    }
    return { id, validation, invoice: await this.get(id) };
  }

  /** Keyword filtering (full-text + structured filters) and/or semantic (vector) search. */
  @Get('search')
  async search(
    @Query('q') q?: string, @Query('mode') mode = 'hybrid', @Query('supplier') supplier?: string, @Query('customer') customer?: string,
    @Query('status') status?: string, @Query('currency') currency?: string, @Query('dateFrom') dateFrom?: string, @Query('dateTo') dateTo?: string,
    @Query('minTotal') minTotal?: string, @Query('maxTotal') maxTotal?: string, @Query('limit') limit = '25',
  ) {
    const lim = Math.min(Math.max(+limit || 25, 1), 100);
    const params: any[] = [];
    const where: string[] = [];
    const p = (v: any) => (params.push(v), `$${params.length}`);
    if (supplier) where.push(`i.supplier_name ILIKE '%'||${p(supplier)}||'%'`);
    if (customer) where.push(`i.customer_name ILIKE '%'||${p(customer)}||'%'`);
    if (status) where.push(`i.status=${p(status)}`);
    if (currency) where.push(`i.currency=${p(currency.toUpperCase())}`);
    if (dateFrom) where.push(`i.invoice_date >= ${p(dateFrom)}::date`);
    if (dateTo) where.push(`i.invoice_date <= ${p(dateTo)}::date`);
    if (minTotal) where.push(`i.total >= ${p(+minTotal)}`);
    if (maxTotal) where.push(`i.total <= ${p(+maxTotal)}`);
    const cols = `i.id, i.document_id, d.filename, i.invoice_number, i.invoice_date, i.supplier_name, i.customer_name, i.total, i.currency, i.status`;
    const base = `FROM invoices i JOIN documents d ON d.id=i.document_id`;

    const wantKeyword = mode !== 'semantic';
    const wantSemantic = mode !== 'keyword' && !!q;
    const scores = new Map<string, { kw: number; sem: number }>();
    let kwRows: any[] = [];

    if (wantKeyword) {
      const kwWhere = [...where];
      let rank = '0';
      if (q) {
        const qp = p(q);
        const like = p(`%${q}%`);
        kwWhere.push(`(i.search_tsv @@ plainto_tsquery('simple', ${qp}) OR i.invoice_number ILIKE ${like} OR i.supplier_name ILIKE ${like} OR i.customer_name ILIKE ${like}
                       OR EXISTS (SELECT 1 FROM line_items l WHERE l.invoice_id=i.id AND l.description ILIKE ${like}))`);
        rank = `ts_rank(i.search_tsv, plainto_tsquery('simple', ${qp}))`;
      }
      kwRows = await this.db.query(`SELECT ${cols}, ${rank} AS kw ${base} ${kwWhere.length ? 'WHERE ' + kwWhere.join(' AND ') : ''} ORDER BY kw DESC, i.created_at DESC LIMIT ${lim}`, params);
      kwRows.forEach((r, n) => scores.set(r.id, { kw: 1 - n / (kwRows.length + 1), sem: 0 }));
    }
    let semRows: any[] = [];
    if (wantSemantic) {
      try {
        const hits: { invoice_id: string; score: number }[] = await this.jobs.call({ type: 'semantic_search', q, limit: lim * 2 }, 15000);
        if (hits?.length) {
          const ids = hits.map((h) => h.invoice_id);
          const w2 = [...where];
          const params2 = [...params.slice(0, params.length - (wantKeyword && q ? 2 : 0))];
          const ip = `$${params2.push(ids)}`;
          w2.push(`i.id = ANY(${ip}::uuid[])`);
          semRows = await this.db.query(`SELECT ${cols} ${base} WHERE ${w2.join(' AND ')}`, params2);
          const sc = new Map(hits.map((h) => [h.invoice_id, h.score]));
          semRows.forEach((r) => {
            const e = scores.get(r.id) || { kw: 0, sem: 0 };
            e.sem = sc.get(r.id) || 0;
            scores.set(r.id, e);
          });
        }
      } catch (e: any) {
        if (mode === 'semantic') throw new BadRequestException('Semantic search unavailable: ' + e.message);
      }
    }
    const merged = new Map<string, any>();
    [...kwRows, ...semRows].forEach((r) => merged.set(r.id, r));
    const results = [...merged.values()]
      .map((r) => ({ ...r, kw: undefined, score: Number(((scores.get(r.id)?.kw || 0) * 0.4 + (scores.get(r.id)?.sem || 0) * 0.6).toFixed(4)), match: { keyword: (scores.get(r.id)?.kw || 0) > 0, semantic: (scores.get(r.id)?.sem || 0) > 0 } }))
      .sort((a, b) => b.score - a.score)
      .slice(0, lim);
    return { mode, count: results.length, results };
  }

  /** Cross-verification: PDF↔PDF or PDF↔Excel (matched on invoice number). */
  @Post('reconcile')
  async reconcile(@Body() body: { a: string; b: string }) {
    if (!body?.a || !body?.b) throw new BadRequestException('Provide document ids "a" and "b"');
    const load = (id: string) => this.db.query(`SELECT invoice_number,invoice_date::text,supplier_name,customer_name,subtotal::float,tax::float,total::float,currency FROM invoices WHERE document_id=$1`, [id]);
    const [A, B] = await Promise.all([load(body.a), load(body.b)]);
    const key = (x: any) => String(x.invoice_number || '').trim().toLowerCase();
    const bmap = new Map(B.filter(key).map((x) => [key(x), x]));
    const out: any[] = [];
    for (const a of A) {
      const b = bmap.get(key(a));
      if (!b) { out.push({ invoice_number: a.invoice_number, status: 'missing_in_b', differences: [] }); continue; }
      bmap.delete(key(a));
      const diffs: any[] = [];
      for (const f of ['total', 'subtotal', 'tax']) if (a[f] != null && b[f] != null && Math.abs(a[f] - b[f]) > 0.02) diffs.push({ field: f, a: a[f], b: b[f] });
      for (const f of ['supplier_name', 'customer_name', 'currency', 'invoice_date']) if (a[f] && b[f] && String(a[f]).toLowerCase() !== String(b[f]).toLowerCase()) diffs.push({ field: f, a: a[f], b: b[f] });
      out.push({ invoice_number: a.invoice_number, status: diffs.length ? 'mismatch' : 'match', differences: diffs });
    }
    for (const b of bmap.values()) out.push({ invoice_number: b.invoice_number, status: 'missing_in_a', differences: [] });
    return { summary: { total: out.length, match: out.filter((o) => o.status === 'match').length }, results: out };
  }

  @Get('metrics')
  async metrics() {
    const status = await this.db.query(`SELECT status, count(*)::int n FROM documents GROUP BY status`);
    const timing = await this.db.one(`SELECT coalesce(avg(duration_ms),0)::int avg_ms, coalesce(max(duration_ms),0)::int max_ms FROM processing_events WHERE stage='complete' AND status<>'failed'`);
    const inv = await this.db.one(`SELECT count(*)::int total, count(*) FILTER (WHERE status='needs_review')::int needs_review FROM invoices`);
    return { documents_by_status: status, processing: timing, invoices: inv };
  }
}

@Controller()
export class HealthController {
  constructor(private db: Db) {}
  @Get('health')
  async health() {
    await this.db.query('SELECT 1');
    return { status: 'ok' };
  }
}
