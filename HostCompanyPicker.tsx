// backend/src/core/auth/super-admin.guard.ts
// Solo il Super Admin globale gestisce le feature flag delle sedi (RF-P01).
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from './authenticated-user.type';

@Injectable()
export class SuperAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<{ user: AuthenticatedUser }>();
    if (!user.isSuperAdmin) {
      throw new ForbiddenException('Funzione riservata al Super Admin');
    }
    return true;
  }
}
