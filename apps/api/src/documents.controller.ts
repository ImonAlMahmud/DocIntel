import {
  BadRequestException, Controller, Delete, Get, NotFoundException, Param, ParseUUIDPipe, Post, Query, Res,
  UploadedFiles, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { createHash, randomUUID } from 'crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, createReadStream as rs, unlinkSync } from 'fs';
import { extname, join, resolve } from 'path';
import type { Response } from 'express';
import { ApiKeyGuard, Db, Jobs } from './services.js';

export const UPLOAD_DIR = resolve(process.env.UPLOAD_DIR || join(process.cwd(), '..', '..', 'storage', 'uploads'));
mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.tif', '.tiff', '.xlsx', '.xls', '.csv']);
const MAX_MB = +(process.env.MAX_UPLOAD_MB || 300);

/** Validate the real content (magic bytes) matches an allowed type — never trust extension/mime alone. */
function sniff(path: string, ext: string): boolean {
  const fd = readFileSync(path).subarray(0, 8);
  const hex = fd.toString('hex');
  if (ext === '.pdf') return fd.subarray(0, 4).toString() === '%PDF';
  if (ext === '.jpg' || ext === '.jpeg') return hex.startsWith('ffd8ff');
  if (ext === '.png') return hex.startsWith('89504e47');
  if (ext === '.tif' || ext === '.tiff') return hex.startsWith('49492a00') || hex.startsWith('4d4d002a');
  if (ext === '.xlsx') return hex.startsWith('504b0304');
  if (ext === '.xls') return hex.startsWith('d0cf11e0');
  if (ext === '.csv') return !fd.includes(0);
  return false;
}

@UseGuards(ApiKeyGuard)
@Controller('api/v1/documents')
export class DocumentsController {
  constructor(private db: Db, private jobs: Jobs) {}

  /** Upload one or many files. Each is stored, registered and queued for background processing. */
  @Post()
  @UseInterceptors(
    FilesInterceptor('files', 50, {
      storage: diskStorage({ destination: UPLOAD_DIR, filename: (_r, _f, cb) => cb(null, randomUUID()) }),
      limits: { fileSize: MAX_MB * 1024 * 1024, files: 50 },
    }),
  )
  async upload(@UploadedFiles() files: Express.Multer.File[]) {
    if (!files?.length) throw new BadRequestException('No files uploaded (use multipart field "files")');
    const out: any[] = [];
    for (const f of files) {
      const name = (f.originalname || 'file').replace(/[^\w.\- ()]/g, '_').slice(0, 200);
      const ext = extname(name).toLowerCase();
      if (!ALLOWED.has(ext) || !sniff(f.path, ext)) {
        try { unlinkSync(f.path); } catch {}
        out.push({ filename: name, accepted: false, error: ALLOWED.has(ext) ? 'File content does not match its type' : `Unsupported type '${ext}'` });
        continue;
      }
      const sha = createHash('sha256').update(readFileSync(f.path)).digest('hex');
      const id = randomUUID();
      await this.db.query(
        `INSERT INTO documents(id, filename, mime, size_bytes, sha256, storage_path) VALUES ($1,$2,$3,$4,$5,$6)`,
        [id, name, f.mimetype, f.size, sha, f.path],
      );
      await this.db.query(`INSERT INTO processing_events(document_id,stage,status,message) VALUES ($1,'upload','ok',$2)`, [id, `${f.size} bytes`]);
      await this.jobs.enqueueDocument(id);
      out.push({ id, filename: name, accepted: true, status: 'queued' });
    }
    return { documents: out };
  }

  @Get()
  list(@Query('status') status?: string, @Query('q') q?: string, @Query('limit') limit = '50', @Query('offset') offset = '0') {
    const lim = Math.min(Math.max(+limit || 50, 1), 200);
    return this.db.query(
      `SELECT d.id, d.filename, d.status, d.progress, d.page_count, d.size_bytes, d.error, d.attempts, d.created_at, d.updated_at,
              (SELECT count(*) FROM invoices i WHERE i.document_id=d.id) AS invoice_count,
              (SELECT count(*) FROM validation_issues v JOIN invoices i ON i.id=v.invoice_id
                 WHERE i.document_id=d.id AND v.severity='error' AND NOT v.resolved) AS error_count
       FROM documents d
       WHERE ($1::text IS NULL OR d.status=$1) AND ($2::text IS NULL OR d.filename ILIKE '%'||$2||'%')
       ORDER BY d.created_at DESC LIMIT $3 OFFSET $4`,
      [status || null, q || null, lim, Math.max(+offset || 0, 0)],
    );
  }

  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const doc = await this.db.one(`SELECT id,filename,mime,size_bytes,sha256,status,progress,page_count,error,attempts,created_at,updated_at FROM documents WHERE id=$1`, [id]);
    if (!doc) throw new NotFoundException('Document not found');
    const events = await this.db.query(`SELECT stage,status,duration_ms,message,at FROM processing_events WHERE document_id=$1 ORDER BY id`, [id]);
    return { ...doc, history: events };
  }

  /** Extracted structured results (invoices, line items, validation issues). */
  @Get(':id/result')
  async result(@Param('id', ParseUUIDPipe) id: string) {
    const doc = await this.db.one(`SELECT id,filename,status,progress,error FROM documents WHERE id=$1`, [id]);
    if (!doc) throw new NotFoundException('Document not found');
    const invoices = await this.db.query(`SELECT * FROM invoices WHERE document_id=$1 ORDER BY seq`, [id]);
    for (const inv of invoices) {
      inv.document_type = inv.raw?.document_type || 'invoice';
      inv.summary = inv.raw?.summary || null;
      inv.raw = undefined;
      inv.search_tsv = undefined;
      inv.line_items = await this.db.query(`SELECT id,position,description,quantity,unit_price,amount FROM line_items WHERE invoice_id=$1 ORDER BY position`, [inv.id]);
      inv.issues = await this.db.query(`SELECT id,code,severity,field,message,resolved FROM validation_issues WHERE invoice_id=$1 ORDER BY severity, id`, [inv.id]);
    }
    return { document: doc, invoices };
  }

  @Get(':id/text')
  async text(@Param('id', ParseUUIDPipe) id: string, @Query('page') page?: string) {
    return this.db.query(
      `SELECT page_no, method, ocr_confidence, left(text, 100000) AS text FROM document_pages
       WHERE document_id=$1 AND ($2::int IS NULL OR page_no=$2) ORDER BY page_no LIMIT 50`,
      [id, page ? +page : null],
    );
  }

  @Get(':id/file')
  async file(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const doc = await this.db.one(`SELECT filename, storage_path, mime FROM documents WHERE id=$1`, [id]);
    if (!doc || !existsSync(doc.storage_path)) throw new NotFoundException('File not found');
    res.setHeader('Content-Type', doc.mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(doc.filename)}"`);
    createReadStream(doc.storage_path).pipe(res);
  }

  /** Re-run the pipeline (typically for failed jobs). */
  @Post(':id/reprocess')
  async reprocess(@Param('id', ParseUUIDPipe) id: string) {
    const doc = await this.db.one(`SELECT status FROM documents WHERE id=$1`, [id]);
    if (!doc) throw new NotFoundException('Document not found');
    if (doc.status === 'processing' || doc.status === 'queued') throw new BadRequestException(`Document is already ${doc.status}`);
    await this.db.query(`UPDATE documents SET status='queued', progress=0, error=NULL, updated_at=now() WHERE id=$1`, [id]);
    await this.db.query(`INSERT INTO processing_events(document_id,stage,status,message) VALUES ($1,'reprocess','queued','requested by user')`, [id]);
    await this.jobs.enqueueDocument(id);
    return { id, status: 'queued' };
  }

  /** Reprocess every failed document at once. */
  @Post('actions/reprocess-failed')
  async reprocessFailed() {
    const rows = await this.db.query(`SELECT id FROM documents WHERE status='failed'`);
    for (const r of rows) {
      await this.db.query(`UPDATE documents SET status='queued', progress=0, error=NULL WHERE id=$1`, [r.id]);
      await this.jobs.enqueueDocument(r.id);
    }
    return { requeued: rows.length };
  }

  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    const doc = await this.db.one(`SELECT storage_path FROM documents WHERE id=$1`, [id]);
    if (!doc) throw new NotFoundException('Document not found');
    await this.db.query(`DELETE FROM documents WHERE id=$1`, [id]);
    try { unlinkSync(doc.storage_path); } catch {}
    return { deleted: id };
  }
}
