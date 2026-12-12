import { Module } from '@nestjs/common';
import { RoutePricesController } from './route-prices.controller';
import { RoutePricesService } from './route-prices.service';
import { RoutePricesImportService } from './route-prices-import.service';
import { AuditModule } from '@/audit/audit.module';

@Module({
  imports: [AuditModule],
  controllers: [RoutePricesController],
  providers: [RoutePricesService, RoutePricesImportService],
  exports: [RoutePricesService],
})
export class RoutePricesModule {}
