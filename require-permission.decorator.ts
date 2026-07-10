// backend/src/modules/branches/branches.controller.ts
import {
  Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, UseGuards,
} from '@nestjs/common';
import { ArrayUnique, IsArray, IsBoolean, IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';
import { ModuleKey } from '@prisma/client';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { AdminGuard } from '../../core/auth/admin.guard';
import { SuperAdminGuard } from '../../core/auth/super-admin.guard';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthenticatedUser } from '../../core/auth/authenticated-user.type';
import { BranchesService } from './branches.service';

class SetModulesDto {
  @IsArray() @ArrayUnique() @IsEnum(ModuleKey, { each: true })
  modulesEnabled!: ModuleKey[];
}
class ParcelSettingsDto { @IsBoolean() parcelForcedDeletionEnabled!: boolean; }
class CreateSpotDto {
  @IsString() code!: string;
  @IsOptional() @IsUUID() reservedForUserId?: string;
}
class SpotReservationDto { @IsOptional() @IsUUID() reservedForUserId?: string; }
class CreateDeskDto { @IsString() code!: string; }

@Controller('branches')
@UseGuards(JwtAuthGuard)
export class BranchesController {
  constructor(private readonly branches: BranchesService) {}

  @Get()
  @UseGuards(AdminGuard)
  list() { return this.branches.list(); }

  @Put(':id/modules')
  @UseGuards(SuperAdminGuard)
  setModules(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetModulesDto,
  ) {
    return this.branches.setModules(actor, id, dto.modulesEnabled);
  }

  @Patch(':id/parcel-settings')
  @UseGuards(AdminGuard)
  parcelSettings(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ParcelSettingsDto) {
    return this.branches.setParcelForcedDeletion(id, dto.parcelForcedDeletionEnabled);
  }

  @Get(':id/parking-spots')
  @UseGuards(AdminGuard)
  listSpots(@Param('id', ParseUUIDPipe) id: string) { return this.branches.listSpots(id); }

  @Post(':id/parking-spots')
  @UseGuards(AdminGuard)
  createSpot(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateSpotDto) {
    return this.branches.createSpot(id, dto.code, dto.reservedForUserId);
  }

  @Patch('parking-spots/:spotId/reservation')
  @UseGuards(AdminGuard)
  setReservation(@Param('spotId', ParseUUIDPipe) spotId: string, @Body() dto: SpotReservationDto) {
    return this.branches.setSpotReservation(spotId, dto.reservedForUserId ?? null);
  }

  @Delete('parking-spots/:spotId')
  @UseGuards(AdminGuard)
  deleteSpot(@Param('spotId', ParseUUIDPipe) spotId: string) {
    return this.branches.deleteSpot(spotId);
  }

  @Get(':id/desks')
  @UseGuards(AdminGuard)
  listDesks(@Param('id', ParseUUIDPipe) id: string) { return this.branches.listDesks(id); }

  @Post(':id/desks')
  @UseGuards(AdminGuard)
  createDesk(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateDeskDto) {
    return this.branches.createDesk(id, dto.code);
  }
}
