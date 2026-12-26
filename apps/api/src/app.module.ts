import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PrismaService } from './common/prisma.service';
import { RealtimeService } from './common/realtime.service';
import { JwtRbacGuard } from './common/auth.guard';
import { AuthController } from './modules/auth/auth.controller';
import { TenantsController } from './modules/tenants/tenants.controller';
import { CatalogController } from './modules/catalog/catalog.controller';
import { PricingController } from './modules/pricing/pricing.controller';
import { PatientsController } from './modules/patients/patients.controller';
import { VisitsController } from './modules/visits/visits.controller';
import { SamplesController } from './modules/samples/samples.controller';
import { ResultsController } from './modules/results/results.controller';
import { ReportingController } from './modules/reporting/reporting.controller';
import { ArchiveController } from './modules/archive/archive.controller';
import { BillingController } from './modules/billing/billing.controller';
import { SyncAuditController } from './modules/sync/sync.controller';
import { RealtimeController } from './modules/realtime/realtime.controller';
import { ContractsDoctorsOutsourceController } from './modules/contracts/contracts.controller';
import { HomeVisitsController } from './modules/home-visits/home-visits.controller';
import { InventoryController } from './modules/inventory/inventory.controller';
import { QualityController } from './modules/quality/quality.controller';
import { NotificationsAndBiController } from './modules/notifications/notifications.controller';
import { AddonsController } from './modules/addons/addons.controller';

@Module({
  controllers: [
    AuthController,
    TenantsController,
    CatalogController,
    PricingController,
    PatientsController,
    VisitsController,
    SamplesController,
    ResultsController,
    ReportingController,
    ArchiveController,
    BillingController,
    SyncAuditController,
    RealtimeController,
    ContractsDoctorsOutsourceController,
    HomeVisitsController,
    InventoryController,
    QualityController,
    NotificationsAndBiController,
    AddonsController,
  ],
  providers: [
    PrismaService,
    RealtimeService,
    {
      provide: APP_GUARD,
      useClass: JwtRbacGuard,
    },
  ],
})
export class AppModule {}
