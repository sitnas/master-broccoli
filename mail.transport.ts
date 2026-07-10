// backend/src/modules/host-companies/host-companies.service.ts
// Anagrafica HostCompanies (Modulo 1, RF-R06/R07).
// REGOLA CHIAVE: il documento GDPR è OBBLIGATORIO — a schema gdprDocumentKey è
// NOT NULL, quindi non può esistere una HostCompany "a metà". La creazione "al
// volo" durante il check-in avviene in due passi lato client (presigned URL →
// upload → POST con la chiave) ma in un solo passo lato DB.
// ⚠️ Nessuna relazione con ParcelRecipients (Modulo 3): anagrafiche separate.
import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { S3Service } from '../../core/s3/s3.service';

@Injectable()
export class HostCompaniesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly s3: S3Service,
  ) {}

  list() {
    return this.prisma.hostCompany.findMany({ orderBy: { name: 'asc' } });
  }

  /** Presigned URL per il caricamento del documento GDPR (PDF). */
  createGdprUploadUrl() {
    return this.s3.createUploadUrl('gdpr-documents', 'application/pdf');
  }

  /** Creazione finalizzabile SOLO con documento GDPR già caricato su S3. */
  async create(name: string, gdprDocumentKey: string) {
    const existing = await this.prisma.hostCompany.findUnique({ where: { name } });
    if (existing) throw new ConflictException(`HostCompany "${name}" già esistente`);
    return this.prisma.hostCompany.create({
      data: { name, gdprDocumentKey, gdprDocumentUploadedAt: new Date() },
    });
  }

  /** Sostituzione documento: UNO solo, non versionato — sovrascrive (RF-R07). */
  async replaceGdprDocument(id: string, gdprDocumentKey: string) {
    const company = await this.prisma.hostCompany.findUniqueOrThrow({ where: { id } });
    await this.s3.deleteObject(company.gdprDocumentKey);
    return this.prisma.hostCompany.update({
      where: { id },
      data: { gdprDocumentKey, gdprDocumentUploadedAt: new Date() },
    });
  }
}
