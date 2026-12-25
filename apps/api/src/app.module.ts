import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { DocumentsController } from './documents.controller.js';
import { HealthController, InvoicesController } from './invoices.controller.js';
import { ApiKeyGuard, Db, Jobs } from './services.js';

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: +(process.env.RATE_LIMIT || 600) }])],
  controllers: [DocumentsController, InvoicesController, HealthController],
  providers: [Db, Jobs, ApiKeyGuard, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
