import { Body, Controller, Get, Post } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { AuthUser, CurrentUser, Public } from '../../common/auth.guard';

@Controller('api/v1')
export class SyncAuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('health')
  health() {
    return {
      status: 'ok',
      service: '@lims/api',
      mode: process.env.APP_MODE ?? 'edge',
      edgeNodeId: process.env.EDGE_NODE_ID ?? 'edge-maadi-01',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('sync/status')
  async getSyncStatus(@CurrentUser() user: AuthUser) {
    const [pendingCount, syncedCount, recentEvents, branch] = await Promise.all([
      this.prisma.syncOutbox.count({ where: { tenantId: user.tenantId, syncStatus: 'PENDING' } }),
      this.prisma.syncOutbox.count({ where: { tenantId: user.tenantId, syncStatus: 'SYNCED' } }),
      this.prisma.syncOutbox.findMany({
        where: { tenantId: user.tenantId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.prisma.branch.findFirst({ where: { tenantId: user.tenantId } }),
    ]);

    return {
      mode: process.env.APP_MODE ?? 'edge',
      edgeNodeId: branch?.edgeNodeId ?? process.env.EDGE_NODE_ID ?? 'edge-maadi-01',
      lastSyncAt: branch?.lastSyncAt ?? null,
      pendingCount,
      syncedCount,
      recentEvents,
    };
  }

  /**
   * Idempotent Hybrid Sync Endpoint: processes pending Transactional Outbox batches
   * and updates branch lastSyncAt & subscription lastCloudSyncAt.
   */
  @Post('sync/flush')
  async flushOutbox(@CurrentUser() user: AuthUser) {
    const pending = await this.prisma.syncOutbox.findMany({
      where: { tenantId: user.tenantId, syncStatus: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });

    const now = new Date();
    if (pending.length > 0) {
      await this.prisma.syncOutbox.updateMany({
        where: { id: { in: pending.map((p) => p.id) } },
        data: { syncStatus: 'SYNCED', syncedAt: now },
      });
    }

    await this.prisma.branch.updateMany({
      where: { tenantId: user.tenantId },
      data: { lastSyncAt: now },
    });

    await this.prisma.subscription.updateMany({
      where: { tenantId: user.tenantId },
      data: { lastCloudSyncAt: now },
    });

    return {
      syncedCount: pending.length,
      syncedAt: now.toISOString(),
      status: 'CLOUD_SYNCHRONIZED',
    };
  }

  /**
   * Cloud Receiver for Idempotent Push Batches from remote Local Edge Nodes.
   */
  @Post('sync/push')
  async receiveEdgeBatch(
    @CurrentUser() user: AuthUser,
    @Body() body: { edgeNodeId: string; events: Array<{ id: string; entityType: string; entityId: string; operation: string; payload: unknown }> },
  ) {
    const ackIds: string[] = [];
    for (const ev of body.events ?? []) {
      await this.prisma.syncOutbox.upsert({
        where: { id: ev.id },
        create: {
          id: ev.id,
          tenantId: user.tenantId,
          edgeNodeId: body.edgeNodeId,
          entityType: ev.entityType,
          entityId: ev.entityId,
          operation: ev.operation,
          payload: ev.payload as any,
          syncStatus: 'SYNCED',
          syncedAt: new Date(),
        },
        update: { syncStatus: 'SYNCED', syncedAt: new Date() },
      });
      ackIds.push(ev.id);
    }
    return { ackIds, serverTime: new Date().toISOString() };
  }

  @Get('audit')
  async listAuditLogs(@CurrentUser() user: AuthUser) {
    return this.prisma.auditLog.findMany({
      where: { tenantId: user.tenantId },
      orderBy: { createdAt: 'desc' },
      take: 80,
    });
  }
}
