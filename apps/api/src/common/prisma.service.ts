import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@lims/db';
import { generateUuidV7 } from '@lims/clinical-engine';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  /**
   * Appends an immutable record to audit_logs for ISO 15189 & financial compliance.
   */
  async recordAudit(params: {
    tenantId: string;
    actorUserId?: string;
    actorName?: string;
    channel?: string;
    action: string;
    entityType: string;
    entityId: string;
    beforeData?: unknown;
    afterData?: unknown;
    ipAddress?: string;
  }) {
    return this.auditLog.create({
      data: {
        id: generateUuidV7(),
        tenantId: params.tenantId,
        actorUserId: params.actorUserId ?? null,
        actorName: params.actorName ?? null,
        channel: params.channel ?? 'WEB',
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        beforeData: (params.beforeData as any) ?? undefined,
        afterData: (params.afterData as any) ?? undefined,
        ipAddress: params.ipAddress ?? null,
      },
    });
  }

  /**
   * Enqueues a transactional outbox event for Hybrid Local-to-Cloud Synchronization.
   */
  async enqueueSyncEvent(params: {
    tenantId: string;
    entityType: string;
    entityId: string;
    operation: string;
    payload: unknown;
  }) {
    return this.syncOutbox.create({
      data: {
        id: generateUuidV7(),
        tenantId: params.tenantId,
        edgeNodeId: process.env.EDGE_NODE_ID ?? 'edge-maadi-01',
        entityType: params.entityType,
        entityId: params.entityId,
        operation: params.operation,
        payload: params.payload as any,
        syncStatus: 'PENDING',
      },
    });
  }
}
