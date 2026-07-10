// backend/src/core/auth/authenticated-user.type.ts
import { Role } from '@prisma/client';

/** Payload utente disponibile su request.user dopo la validazione JWT. */
export interface AuthenticatedUser {
  id: string;
  role: Role;
  branchId: string;
  isSuperAdmin: boolean;
}
