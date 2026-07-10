// backend/src/modules/users/users.service.ts
// Provisioning utenti (RF-P03): l'Admin seleziona il dipendente dall'anagrafica
// ESTERNA (mock, contratto stabile) e assegna SOLO il ruolo. Nome/cognome/email/
// sede arrivano dai dati esterni. Ogni azione sensibile va su AuditLog.
import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../../core/audit/audit.service';
import { ExternalEmployeesService } from '../external-employees/external-employees.service';
import type { AuthenticatedUser } from '../../core/auth/authenticated-user.type';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly external: ExternalEmployeesService,
  ) {}

  list(params: { branchId?: string; cursor?: string; take?: number }) {
    return this.prisma.user.findMany({
      where: params.branchId ? { branchId: params.branchId } : undefined,
      take: Math.min(params.take ?? 50, 100),
      ...(params.cursor ? { skip: 1, cursor: { id: params.cursor } } : {}),
      orderBy: { lastName: 'asc' },
      select: {
        id: true, firstName: true, lastName: true, email: true,
        role: true, isActive: true, isSuperAdmin: true,
        branch: { select: { id: true, name: true } },
      },
    });
  }

  /** Crea l'utenza: dati dall'esterno, dall'Admin SOLO il ruolo. */
  async createFromExternal(actor: AuthenticatedUser, externalEmployeeId: string, role: Role) {
    const employee = await this.external.findById(externalEmployeeId);
    if (!employee) throw new NotFoundException('Dipendente non trovato nell\'anagrafica esterna');

    const duplicate = await this.prisma.user.findFirst({
      where: { OR: [{ externalEmployeeId }, { email: employee.email }] },
    });
    if (duplicate) throw new ConflictException('Utenza già esistente per questo dipendente');

    const branch = await this.prisma.branch.findUnique({ where: { name: employee.branchName } });
    if (!branch) {
      throw new UnprocessableEntityException(
        `La sede "${employee.branchName}" dell'anagrafica esterna non esiste a sistema`,
      );
    }

    // Password provvisoria random: il flusso di primo accesso la fa cambiare.
    const temporaryPassword = randomBytes(12).toString('base64url');
    const user = await this.prisma.user.create({
      data: {
        externalEmployeeId,
        firstName: employee.firstName,
        lastName: employee.lastName,
        email: employee.email,
        passwordHash: await bcrypt.hash(temporaryPassword, 12),
        role,
        branchId: branch.id,
      },
    });

    await this.audit.record({
      actorUserId: actor.id,
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: user.id,
      metadata: { role, externalEmployeeId, branchId: branch.id },
    });

    // La temporary password è restituita UNA volta all'Admin (o inviata via
    // email di benvenuto in una iterazione successiva).
    return { user, temporaryPassword };
  }

  /** Riassegnazione sede: un utente appartiene a UNA sede alla volta. */
  async changeBranch(actor: AuthenticatedUser, userId: string, branchId: string) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundException('Sede inesistente');

    const before = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const user = await this.prisma.user.update({ where: { id: userId }, data: { branchId } });

    await this.audit.record({
      actorUserId: actor.id,
      action: 'USER_BRANCH_CHANGED',
      entityType: 'User',
      entityId: userId,
      metadata: { from: before.branchId, to: branchId },
    });
    return user;
  }

  async setActive(actor: AuthenticatedUser, userId: string, isActive: boolean) {
    const user = await this.prisma.user.update({ where: { id: userId }, data: { isActive } });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'USER_UPDATED',
      entityType: 'User',
      entityId: userId,
      metadata: { isActive },
    });
    return user;
  }
}
