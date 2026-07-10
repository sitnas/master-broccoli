// backend/src/modules/users/users.controller.ts
// Gestione utenti: riservata all'Admin. Non essendo un "modulo di sede" ma una
// funzione di piattaforma, il gate è sul ruolo (AdminGuard) e non su
// RolePermissions — coerente con RF-P02 che riguarda i permessi dei MODULI.
import {
  Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards,
} from '@nestjs/common';
import { IsBoolean, IsEnum, IsString, IsUUID } from 'class-validator';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { AdminGuard } from '../../core/auth/admin.guard';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthenticatedUser } from '../../core/auth/authenticated-user.type';
import { UsersService } from './users.service';

class CreateUserDto {
  @IsString() externalEmployeeId!: string;
  @IsEnum(Role) role!: Role;
}
class ChangeBranchDto {
  @IsUUID() branchId!: string;
}
class SetActiveDto {
  @IsBoolean() isActive!: boolean;
}

@Controller('users')
@UseGuards(JwtAuthGuard, AdminGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@Query('branchId') branchId?: string, @Query('cursor') cursor?: string) {
    return this.users.list({ branchId, cursor });
  }

  @Post()
  create(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateUserDto) {
    return this.users.createFromExternal(actor, dto.externalEmployeeId, dto.role);
  }

  @Patch(':id/branch')
  changeBranch(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeBranchDto,
  ) {
    return this.users.changeBranch(actor, id, dto.branchId);
  }

  @Patch(':id/active')
  setActive(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetActiveDto,
  ) {
    return this.users.setActive(actor, id, dto.isActive);
  }
}
