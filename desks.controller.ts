// backend/src/modules/reception/reception.controller.ts
// La visualizzazione di foto documento e firma passa da endpoint dedicati che
// generano AuditLog (DOCUMENT_PHOTO_VIEWED / SIGNATURE_VIEWED) prima di
// restituire il presigned GET — è così che l'audit trail resta completo.
import {
  Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post, Query, UseGuards,
} from '@nestjs/common';
import {
  IsEnum, IsISO8601, IsObject, IsOptional, IsString, IsUUID, ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DistanceRange } from '@prisma/client';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { ModuleAccessGuard } from '../../core/permissions/module-access.guard';
import { RequirePermission } from '../../core/permissions/require-permission.decorator';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthenticatedUser } from '../../core/auth/authenticated-user.type';
import { PrismaService } from '../../core/prisma/prisma.service';
import { S3Service } from '../../core/s3/s3.service';
import { AuditService } from '../../core/audit/audit.service';
import { ReceptionService } from './reception.service';

class VisitorDto {
  @IsString() firstName!: string;
  @IsString() lastName!: string;
  @IsOptional() @IsString() email?: string;
}
class CreateCheckInDto {
  @IsObject() @ValidateNested() @Type(() => VisitorDto) visitor!: VisitorDto;
  @IsUUID() hostCompanyId!: string;
  @IsEnum(DistanceRange) distanceRange!: DistanceRange;
  @IsOptional() @IsString() documentPhotoKey?: string;
  @IsOptional() @IsString() signatureKey?: string;
  @IsOptional() @IsISO8601() checkedInAt?: string; // solo sync offline
}

@Controller('reception')
@UseGuards(JwtAuthGuard, ModuleAccessGuard)
export class ReceptionController {
  constructor(
    private readonly reception: ReceptionService,
    private readonly prisma: PrismaService,
    private readonly s3: S3Service,
    private readonly audit: AuditService,
  ) {}

  @Post('uploads/document-photo')
  @RequirePermission('RECEPTION', 'CREATE')
  photoUploadUrl() { return this.reception.createUploadUrl('document-photo'); }

  @Post('uploads/signature')
  @RequirePermission('RECEPTION', 'CREATE')
  signatureUploadUrl() { return this.reception.createUploadUrl('signature'); }

  @Post('check-ins')
  @RequirePermission('RECEPTION', 'CREATE')
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCheckInDto) {
    return this.reception.createCheckIn(user, dto);
  }

  @Get('check-ins')
  @RequirePermission('RECEPTION', 'VIEW')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('cursor') cursor?: string,
    @Query('onlyPresent') onlyPresent?: string,
  ) {
    return this.prisma.checkIn.findMany({
      where: {
        branchId: user.branchId,
        ...(onlyPresent === 'true' ? { checkedOutAt: null } : {}),
      },
      take: 50,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { checkedInAt: 'desc' },
      include: {
        visitor: { select: { firstName: true, lastName: true, email: true } },
        hostCompany: { select: { id: true, name: true } },
      },
    });
  }

  @Post('check-ins/:id/check-out')
  @RequirePermission('RECEPTION', 'UPDATE')
  checkOut(@Param('id', ParseUUIDPipe) id: string) {
    return this.reception.checkOut(id);
  }

  @Get('check-ins/:id/document-photo-url')
  @RequirePermission('RECEPTION', 'VIEW')
  async photoUrl(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    const checkIn = await this.prisma.checkIn.findFirst({
      where: { id, branchId: user.branchId },
    });
    if (!checkIn?.documentPhotoKey) throw new NotFoundException('Foto non presente');
    await this.audit.record({
      actorUserId: user.id, action: 'DOCUMENT_PHOTO_VIEWED',
      entityType: 'CheckIn', entityId: id,
    });
    return { url: await this.s3.createDownloadUrl(checkIn.documentPhotoKey) };
  }

  @Get('check-ins/:id/signature-url')
  @RequirePermission('RECEPTION', 'VIEW')
  async signatureUrl(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    const checkIn = await this.prisma.checkIn.findFirst({
      where: { id, branchId: user.branchId },
    });
    if (!checkIn?.signatureKey) throw new NotFoundException('Firma non presente');
    await this.audit.record({
      actorUserId: user.id, action: 'SIGNATURE_VIEWED',
      entityType: 'CheckIn', entityId: id,
    });
    return { url: await this.s3.createDownloadUrl(checkIn.signatureKey) };
  }
}
