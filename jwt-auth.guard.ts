// backend/src/modules/parcels/parcels.controller.ts
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { IsEmail, IsString, IsUUID, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { ModuleAccessGuard } from '../../core/permissions/module-access.guard';
import { RequirePermission } from '../../core/permissions/require-permission.decorator';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthenticatedUser } from '../../core/auth/authenticated-user.type';
import { PrismaService } from '../../core/prisma/prisma.service';
import { ParcelsService } from './parcels.service';

class CreateRecipientDto {
  @IsString() @MinLength(2) name!: string;
  @IsEmail() email!: string;
}
class RegisterParcelDto {
  @IsUUID() recipientId!: string;
  @IsString() @MinLength(2) senderName!: string; // testo libero (RF-C02)
}

@Controller('parcels')
@UseGuards(JwtAuthGuard, ModuleAccessGuard)
export class ParcelsController {
  constructor(
    private readonly parcels: ParcelsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('recipients')
  @RequirePermission('PARCELS', 'VIEW')
  searchRecipients(@Query('search') search = '') {
    return this.prisma.parcelRecipient.findMany({
      where: search
        ? { OR: [{ name: { contains: search, mode: 'insensitive' } }, { email: { contains: search, mode: 'insensitive' } }] }
        : undefined,
      take: 20,
      orderBy: { name: 'asc' },
    });
  }

  @Post('recipients')
  @RequirePermission('PARCELS', 'CREATE')
  createRecipient(@Body() dto: CreateRecipientDto) {
    return this.parcels.findOrCreateRecipient(dto.name, dto.email);
  }

  @Post()
  @RequirePermission('PARCELS', 'CREATE')
  register(@CurrentUser() user: AuthenticatedUser, @Body() dto: RegisterParcelDto) {
    return this.parcels.registerParcel(user, dto);
  }

  @Get()
  @RequirePermission('PARCELS', 'VIEW')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('status') status?: 'IN_RECEPTION' | 'NOTIFIED' | 'COLLECTED',
    @Query('cursor') cursor?: string,
  ) {
    return this.prisma.parcel.findMany({
      where: { branchId: user.branchId, ...(status ? { status } : {}) },
      take: 50,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { createdAt: 'desc' },
      include: { recipient: true },
    });
  }

  @Post(':id/collect')
  @RequirePermission('PARCELS', 'UPDATE')
  collect(@Param('id', ParseUUIDPipe) id: string) {
    return this.parcels.markCollected(id);
  }
}
