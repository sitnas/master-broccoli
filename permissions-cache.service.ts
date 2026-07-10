// backend/src/modules/branches/branches.service.ts
// Feature flag moduli (Super Admin), toggle cancellazione pacchi (Admin),
// gestione posti parcheggio (con riserva Manager) e scrivanie.
import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { ModuleKey } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../../core/audit/audit.service';
import type { AuthenticatedUser } from '../../core/auth/authenticated-user.type';

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list() {
    return this.prisma.branch.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true, name: true, modulesEnabled: true, parcelForcedDeletionEnabled: true,
        _count: { select: { users: true, parkingSpots: true, desks: true } },
      },
    });
  }

  /** SOLO Super Admin (guard a monte). Audit BRANCH_MODULES_CHANGED. */
  async setModules(actor: AuthenticatedUser, branchId: string, modulesEnabled: ModuleKey[]) {
    const before = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!before) throw new NotFoundException('Sede inesistente');

    const branch = await this.prisma.branch.update({
      where: { id: branchId },
      data: { modulesEnabled },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'BRANCH_MODULES_CHANGED',
      entityType: 'Branch',
      entityId: branchId,
      metadata: { from: before.modulesEnabled, to: modulesEnabled },
    });
    return branch;
  }

  /** Toggle Admin RF-C05: cancellazione forzata pacchi mai ritirati a 30gg. */
  setParcelForcedDeletion(branchId: string, enabled: boolean) {
    return this.prisma.branch.update({
      where: { id: branchId },
      data: { parcelForcedDeletionEnabled: enabled },
    });
  }

  // ── Posti parcheggio (numero posti gestibile da Admin, RF-K02) ──
  listSpots(branchId: string) {
    return this.prisma.parkingSpot.findMany({
      where: { branchId },
      orderBy: { code: 'asc' },
      include: { reservedForUser: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  async createSpot(branchId: string, code: string, reservedForUserId?: string) {
    if (reservedForUserId) await this.assertManagerInBranch(reservedForUserId, branchId);
    return this.prisma.parkingSpot.create({
      data: { branchId, code, reservedForUserId: reservedForUserId ?? null },
    });
  }

  /** Assegna/rimuove il posto FISSO Manager (null = torna nel pool pubblico). */
  async setSpotReservation(spotId: string, reservedForUserId: string | null) {
    if (reservedForUserId) {
      const spot = await this.prisma.parkingSpot.findUniqueOrThrow({ where: { id: spotId } });
      await this.assertManagerInBranch(reservedForUserId, spot.branchId);
    }
    return this.prisma.parkingSpot.update({
      where: { id: spotId },
      data: { reservedForUserId },
    });
  }

  async deleteSpot(spotId: string) {
    // Le prenotazioni future esistenti bloccano la rimozione: scelta esplicita
    // per non cancellare silenziosamente prenotazioni altrui.
    const futureBookings = await this.prisma.parkingBooking.count({
      where: { spotId, bookingDate: { gte: new Date() } },
    });
    if (futureBookings > 0) {
      throw new UnprocessableEntityException(
        'Il posto ha prenotazioni future: cancellarle prima di rimuoverlo',
      );
    }
    await this.prisma.parkingSpot.delete({ where: { id: spotId } });
  }

  // ── Scrivanie ──
  listDesks(branchId: string) {
    return this.prisma.desk.findMany({ where: { branchId }, orderBy: { code: 'asc' } });
  }

  createDesk(branchId: string, code: string) {
    return this.prisma.desk.create({ data: { branchId, code } });
  }

  private async assertManagerInBranch(userId: string, branchId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.role !== 'MANAGER' || user.branchId !== branchId) {
      throw new UnprocessableEntityException(
        'Il posto fisso è assegnabile solo a un Manager della stessa sede',
      );
    }
  }
}
