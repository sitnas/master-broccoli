// backend/src/modules/host-companies/host-companies.module.ts
import { Module } from '@nestjs/common';
import { HostCompaniesController } from './host-companies.controller';
import { HostCompaniesService } from './host-companies.service';

@Module({
  controllers: [HostCompaniesController],
  providers: [HostCompaniesService],
  exports: [HostCompaniesService],
})
export class HostCompaniesModule {}
