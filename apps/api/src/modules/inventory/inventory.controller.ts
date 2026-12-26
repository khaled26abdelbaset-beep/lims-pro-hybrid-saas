import { Body, Controller, Get, Inject, NotFoundException, Param, Post } from '@nestjs/common';
import { generateUuidV7 } from '@lims/clinical-engine';
import { PrismaService } from '../../common/prisma.service';
import { RealtimeService } from '../../common/realtime.service';
import { AuthUser, CurrentUser, Roles } from '../../common/auth.guard';

@Controller('api/v1/inventory')
export class InventoryController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
  ) {}

  @Get()
  async listInventory(@CurrentUser() user: AuthUser) {
    const items = await this.prisma.inventoryItem.findMany({
      where: { tenantId: user.tenantId },
      include: {
        boms: { include: { test: { select: { code: true, nameAr: true, basePrice: true } } } },
        transactions: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
      orderBy: { stockQty: 'asc' },
    });

    const now = Date.now();
    const soonThreshold = now + 45 * 86_400_000;

    return items.map((item) => ({
      ...item,
      isLowStock: item.stockQty <= item.reorderLevel,
      isExpiringSoon: item.expiryDate ? item.expiryDate.getTime() <= soonThreshold : false,
      totalValuation: Number((item.stockQty * item.unitCost).toFixed(2)),
    }));
  }

  @Roles('LAB_OWNER', 'ACCOUNTANT', 'CHEMIST')
  @Post('items')
  async createItem(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      sku: string;
      nameAr: string;
      nameEn?: string;
      category: string;
      unit: string;
      stockQty: number;
      reorderLevel: number;
      unitCost: number;
      lotNumber?: string;
      expiryDate?: string;
      supplierName?: string;
    },
  ) {
    return this.prisma.inventoryItem.create({
      data: {
        id: generateUuidV7(),
        tenantId: user.tenantId,
        sku: body.sku.toUpperCase(),
        nameAr: body.nameAr,
        nameEn: body.nameEn ?? body.nameAr,
        category: body.category,
        unit: body.unit,
        stockQty: Number(body.stockQty) || 0,
        reorderLevel: Number(body.reorderLevel) || 20,
        unitCost: Number(body.unitCost) || 0,
        lotNumber: body.lotNumber ?? null,
        expiryDate: body.expiryDate ? new Date(body.expiryDate) : null,
        supplierName: body.supplierName ?? null,
      },
    });
  }

  @Roles('LAB_OWNER', 'ACCOUNTANT', 'CHEMIST')
  @Post('items/:id/adjust')
  async adjustStock(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { qtyDelta: number; txType?: string; notes?: string; channel?: string },
  ) {
    const item = await this.prisma.inventoryItem.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!item) throw new NotFoundException('Inventory item not found');

    const newStock = Math.max(0, item.stockQty + Number(body.qtyDelta));
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.inventoryTransaction.create({
        data: {
          id: generateUuidV7(),
          tenantId: user.tenantId,
          inventoryItemId: id,
          txType: body.txType ?? (body.qtyDelta >= 0 ? 'STOCK_IN' : 'ADJUSTMENT'),
          qtyDelta: Number(body.qtyDelta),
          notes: body.notes ?? null,
          createdById: user.userId,
        },
      });
      return tx.inventoryItem.update({
        where: { id },
        data: { stockQty: newStock },
      });
    });

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'INVENTORY_UPDATED',
      channel: body.channel ?? 'WEB',
      summaryAr: `تحديث رصيد المخزن (${item.nameAr}): الرصيد الحالي ${updated.stockQty} ${item.unit}`,
      entityType: 'INVENTORY_ITEM',
      entityId: id,
    });

    return updated;
  }

  @Get('transactions')
  async listTransactions(@CurrentUser() user: AuthUser) {
    return this.prisma.inventoryTransaction.findMany({
      where: { tenantId: user.tenantId },
      include: { inventoryItem: { select: { sku: true, nameAr: true, unit: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }
}
