// backend/src/core/permissions/module-access.guard.ts
// Autorizzazione SERVER-SIDE (RF-P02): il frontend nasconde la UI,
// ma la verità sui permessi vive qui. Verifica in ordine:
//   1. il modulo è abilitato nella sede dell'utente (Branch.modulesEnabled)
//   2. il ruolo dell'utente ha il permesso (RolePermissions, via cache)
// Il Super Admin bypassa solo per la gestione feature flag, non in generale.
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service';
import { PermissionsCacheService } from './permissions-cache.service';
import { PERMISSION_KEY, RequiredPermission } from './require-permission.decorator';
import type { AuthenticatedUser } from '../auth/authenticated-user.type';

@Injectable()
export class ModuleAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsCacheService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<RequiredPermission | undefined>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required) return true; // endpoint senza permesso dichiarato: solo JWT

    const request = context.switchToHttp().getRequest<{ user: AuthenticatedUser }>();
    const user = request.user;

    const branch = await this.prisma.branch.findUnique({
      where: { id: user.branchId },
      select: { modulesEnabled: true },
    });
    if (!branch || !branch.modulesEnabled.includes(required.module)) {
      throw new ForbiddenException(`Modulo ${required.module} non attivo nella sede`);
    }

    const allowed = await this.permissions.isAllowed(user.role, required.module, required.action);
    if (!allowed) {
      throw new ForbiddenException(
        `Il ruolo ${user.role} non ha il permesso ${required.action} su ${required.module}`,
      );
    }
    return true;
  }
}
