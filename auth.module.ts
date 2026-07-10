// backend/src/modules/external-employees/external-employees.controller.ts
// Contratto stabile del mock: GET /external/employees?search=<testo>
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { AdminGuard } from '../../core/auth/admin.guard';
import { ExternalEmployeesService } from './external-employees.service';

@Controller('external/employees')
@UseGuards(JwtAuthGuard, AdminGuard)
export class ExternalEmployeesController {
  constructor(private readonly external: ExternalEmployeesService) {}

  @Get()
  search(@Query('search') search = '') {
    return this.external.search(search);
  }
}
