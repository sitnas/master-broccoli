// backend/src/core/auth/admin.guard.ts
// Gate di piattaforma per le funzioni riservate all'Admin (gestione utenti,
// anagrafiche, configurazioni). Distinto dal ModuleAccessGuard, che governa i
// permessi dinamici dei MODULI di sede.
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from './authenticated-user.type';

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<{ user: AuthenticatedUser }>();
    if (user.role !== 'ADMIN' && !user.isSuperAdmin) {
      throw new ForbiddenException('Funzione riservata agli Admin');
    }
    return true;
  }
}
