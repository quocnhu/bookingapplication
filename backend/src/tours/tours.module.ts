import { Module } from '@nestjs/common';
import { ToursController } from './tours.controller';
import { ToursService } from './tours.service';
import { ToursImportService } from './tours-import.service';
import { AuditModule } from '@/audit/audit.module';
import { RegionsModule } from '@/regions/regions.module';

@Module({
  imports: [AuditModule, RegionsModule],
  controllers: [ToursController],
  providers: [ToursService, ToursImportService],
  exports: [ToursService],
})
export class ToursModule {}
