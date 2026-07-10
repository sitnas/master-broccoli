// backend/src/modules/parking/parking.controller.ts
import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { IsISO8601 } from 'class-validator';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import { ModuleAccessGuard } from '../../core/permissions/module-access.guard';
import { RequirePermission } from '../../core/permissions/require-permission.decorator';
import type { AuthenticatedUser } from '../../core/auth/authenticated-user.type';
import { ParkingService } from './parking.service';

class BookParkingDto {
  /** Giorno da prenotare, formato yyyy-MM-dd (interpretato in Europe/Rome). */
  @IsISO8601({ strict: true })
  bookingDate!: string;
}

@Controller('parking')
@UseGuards(JwtAuthGuard, ModuleAccessGuard)
export class ParkingController {
  constructor(private readonly parking: ParkingService) {}

  @Get('availability')
  @RequirePermission('PARKING', 'VIEW')
  getAvailability(@CurrentUser() user: AuthenticatedUser) {
    return this.parking.getAvailability(user);
  }

  @Post('bookings')
  @RequirePermission('PARKING', 'CREATE')
  book(@CurrentUser() user: AuthenticatedUser, @Body() dto: BookParkingDto) {
    return this.parking.book(user, dto.bookingDate);
  }

  @Delete('bookings/:id')
  @RequirePermission('PARKING', 'DELETE')
  cancel(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.parking.cancel(user, id);
  }
}
