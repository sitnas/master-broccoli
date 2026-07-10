// backend/src/modules/external-employees/external-employees.module.ts
import { Module } from '@nestjs/common';
import { ExternalEmployeesController } from './external-employees.controller';
import { ExternalEmployeesService } from './external-employees.service';

@Module({
  controllers: [ExternalEmployeesController],
  providers: [ExternalEmployeesService],
  exports: [ExternalEmployeesService],
})
export class ExternalEmployeesModule {}
