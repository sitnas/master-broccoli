// backend/src/core/permissions/require-permission.decorator.ts
import { SetMetadata } from '@nestjs/common';
import { ModuleKey, PermissionAction } from '@prisma/client';

export const PERMISSION_KEY = 'required_permission';

export interface RequiredPermission {
  module: ModuleKey;
  action: PermissionAction;
}

/** Dichiara il permesso richiesto da un endpoint: @RequirePermission('PARKING', 'CREATE') */
export const RequirePermission = (module: ModuleKey, action: PermissionAction) =>
  SetMetadata(PERMISSION_KEY, { module, action } satisfies RequiredPermission);
