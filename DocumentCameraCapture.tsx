// backend/src/core/audit/audit.service.ts
// Audit trail immutabile (RF-S02): SOLO append. Nessun metodo di update/delete
// è esposto; in produzione revocare UPDATE/DELETE al ruolo DB applicativo.
// Distinto dai log applicativi (Logger NestJS, retention 30-90gg).
import { Injectable } from '@nestjs/common';
import { AuditAction, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(params: {
    actorUserId: string | null;
    action: AuditAction;
    entityType: string;
    entityId: string;
    metadata?: Prisma.InputJsonValue;
  }): Promise<void> {
    await this.prisma.auditLog.create({ data: params });
  }
}
