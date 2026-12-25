import { Injectable, OnModuleDestroy, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Pool, types } from 'pg';
import { Queue, QueueEvents } from 'bullmq';
import { timingSafeEqual } from 'crypto';

types.setTypeParser(1082, (v: string) => v); // DATE -> 'YYYY-MM-DD' (no timezone shifting)
types.setTypeParser(1700, (v: string) => parseFloat(v)); // NUMERIC -> number
types.setTypeParser(20, (v: string) => parseInt(v, 10)); // BIGINT / count(*)

export const QUEUE_NAME = process.env.QUEUE_NAME || 'documents';
const connection = { host: process.env.REDIS_HOST || 'localhost', port: +(process.env.REDIS_PORT || 6379) };

@Injectable()
export class Db implements OnModuleDestroy {
  pool = new Pool({ connectionString: process.env.DATABASE_URL || 'postgresql://postgres@localhost:5432/docintel', max: 10 });
  query<T = any>(text: string, params: any[] = []) {
    return this.pool.query(text, params).then((r) => r.rows as T[]);
  }
  async one<T = any>(text: string, params: any[] = []) {
    return (await this.query<T>(text, params))[0];
  }
  onModuleDestroy() {
    return this.pool.end();
  }
}

@Injectable()
export class Jobs implements OnModuleDestroy {
  queue = new Queue(QUEUE_NAME, { connection });
  events = new QueueEvents(QUEUE_NAME, { connection });

  /** Enqueue a document for OCR/AI processing: 3 attempts with exponential backoff. */
  enqueueDocument(documentId: string) {
    return this.queue.add(
      'process',
      { type: 'process', documentId },
      { attempts: 3, backoff: { type: 'exponential', delay: 3000 }, removeOnComplete: 1000, removeOnFail: 5000 },
    );
  }

  /** Short synchronous-style task executed by the Python worker (revalidate, semantic search). */
  async call<T = any>(data: Record<string, any>, timeoutMs = 20000): Promise<T> {
    const job = await this.queue.add('rpc', data, { removeOnComplete: true, removeOnFail: true, priority: 1 });
    return (await job.waitUntilFinished(this.events, timeoutMs)) as T;
  }

  async onModuleDestroy() {
    await this.queue.close();
    await this.events.close();
  }
}

/** API-key guard (set API_KEY to enable). Constant-time comparison. */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const expected = process.env.API_KEY;
    if (!expected) return true;
    const req = ctx.switchToHttp().getRequest();
    const got = String(req.headers['x-api-key'] || '');
    const a = Buffer.from(got);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new UnauthorizedException('Invalid API key');
    return true;
  }
}
