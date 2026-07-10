// backend/src/core/permissions/permissions.controller.ts
// UI "Gestione Anagrafiche → Permessi": lettura e aggiornamento della matrice
// dinamica. Ogni salvataggio invalida la cache backend e genera AuditLog.
import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { IsArray, IsBoolean, IsEnum, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ModuleKey, PermissionAction, Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminGuard } from '../auth/admin.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/authenticated-user.type';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PermissionsCacheService } from './permissions-cache.service';

class PermissionEntryDto {
  @IsEnum(Role) role!: Role;
  @IsEnum(ModuleKey) module!: ModuleKey;
  @IsEnum(PermissionAction) action!: PermissionAction;
  @IsBoolean() allowed!: boolean;
}
class UpdatePermissionsDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => PermissionEntryDto)
  entries!: PermissionEntryDto[];
}

@Controller('permissions')
@UseGuards(JwtAuthGuard, AdminGuard)
export class PermissionsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: PermissionsCacheService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  list() {
    return this.prisma.rolePermission.findMany({
      orderBy: [{ role: 'asc' }, { module: 'asc' }, { action: 'asc' }],
    });
  }

  @Put()
  async update(@CurrentUser() actor: AuthenticatedUser, @Body() dto: UpdatePermissionsDto) {
    await this.prisma.$transaction(
      dto.entries.map((e) =>
        this.prisma.rolePermission.upsert({
          where: { role_module_action: { role: e.role, module: e.module, action: e.action } },
          update: { allowed: e.allowed },
          create: e,
        }),
      ),
    );
    this.cache.invalidate();
    await this.audit.record({
      actorUserId: actor.id,
      action: 'ROLE_PERMISSION_CHANGED',
      entityType: 'RolePermission',
      entityId: 'matrix',
      metadata: { entries: dto.entries.length },
    });
    return { updated: dto.entries.length };
  }
}
