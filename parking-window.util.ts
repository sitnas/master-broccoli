// backend/prisma/schema.prisma
// Schema DB definitivo — WorkHub (20 sedi, ~10.000 utenti)
//
// ⚠️ Considerazione architetturale — Prisma vs TypeORM:
// Prisma è stato scelto perché lo schema dichiarativo funge anche da documentazione
// del modello dati (coerenza PRD ↔ DB ↔ codice), le migrazioni sono generate e
// verificabili, e i tipi TypeScript generati eliminano intere classi di bug.
// Trade-off accettato: meno controllo su query SQL molto complesse (mitigabile
// con $queryRaw dove serve) rispetto al QueryBuilder di TypeORM.

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ─────────────────────────────────────────────────────────────
// ENUMS
// ─────────────────────────────────────────────────────────────

/// I 4 ruoli sono AZIENDALI: un utente ha lo stesso ruolo in tutta l'azienda.
enum Role {
  ADMIN
  MANAGER
  EMPLOYEE
  RECEPTIONIST
}

/// Chiavi dei moduli attivabili per sede (feature flag on/off, nessuna sotto-granularità).
enum ModuleKey {
  RECEPTION
  PARKING
  PARCELS
  DESKS
}

/// Azioni su cui i permessi sono configurabili da UI ("Gestione Anagrafiche").
enum PermissionAction {
  VIEW
  CREATE
  UPDATE
  DELETE
  MANAGE // gestione anagrafiche/configurazione del modulo
}

/// Range distanza percorsa dal visitatore (Modulo 1).
enum DistanceRange {
  KM_0_10
  KM_10_30
  KM_30_50
  KM_OVER_50
}

enum ParcelStatus {
  IN_RECEPTION
  NOTIFIED
  COLLECTED
}

enum DeskSlot {
  FULL_DAY
  MORNING
  AFTERNOON
}

/// Azioni tracciate nell'audit trail immutabile (RF-S02).
enum AuditAction {
  USER_CREATED
  USER_UPDATED
  USER_DELETED
  USER_BRANCH_CHANGED
  DOCUMENT_PHOTO_VIEWED
  SIGNATURE_VIEWED
  ROLE_PERMISSION_CHANGED
  BRANCH_MODULES_CHANGED
}

// ─────────────────────────────────────────────────────────────
// PIATTAFORMA: Sedi, Utenti, Permessi
// ─────────────────────────────────────────────────────────────

model Branch {
  id       String @id @default(uuid()) @db.Uuid
  name     String @unique
  timezone String @default("Europe/Rome")

  /// Feature flag moduli: on/off semplice, gestita dal Super Admin.
  modulesEnabled ModuleKey[]

  /// Toggle Admin (Modulo 3): cancellazione forzata pacchi non ritirati a 30gg.
  parcelForcedDeletionEnabled Boolean @default(false)

  users           User[]
  checkIns        CheckIn[]
  parkingSpots    ParkingSpot[]
  parkingBookings ParkingBooking[]
  parcels         Parcel[]
  desks           Desk[]
  deskBookings    DeskBooking[]

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@map("branches")
}

model User {
  id String @id @default(uuid()) @db.Uuid

  /// ID del dipendente nell'anagrafica esterna (punto di integrazione futura).
  externalEmployeeId String @unique

  firstName    String
  lastName     String
  email        String @unique
  passwordHash String

  /// Ruolo unico, valido per l'intera azienda (non per sede).
  role Role

  /// Super Admin globale: gestisce le feature flag di tutte le sedi.
  isSuperAdmin Boolean @default(false)

  isActive Boolean @default(true)

  /// Un utente appartiene a UNA sola sede alla volta (riassegnabile da Admin).
  branchId String @db.Uuid
  branch   Branch @relation(fields: [branchId], references: [id])

  parkingBookings   ParkingBooking[]
  deskBookings      DeskBooking[]
  reservedSpot      ParkingSpot?     @relation("ManagerFixedSpot")
  createdCheckIns   CheckIn[]        @relation("CheckInCreatedBy")
  auditLogs         AuditLog[]

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([branchId])
  @@map("users")
}

/// Permessi DINAMICI (non hardcoded): riga = (ruolo, modulo, azione) → consentito.
/// Configurabile da UI "Gestione Anagrafiche". Il seed popola i default.
model RolePermission {
  id      String           @id @default(uuid()) @db.Uuid
  role    Role
  module  ModuleKey
  action  PermissionAction
  allowed Boolean          @default(false)

  updatedAt DateTime @updatedAt

  @@unique([role, module, action])
  @@map("role_permissions")
}

// ─────────────────────────────────────────────────────────────
// MODULO 1 — DIGITAL RECEPTION
// ─────────────────────────────────────────────────────────────

/// Azienda del gruppo che OSPITA il visitatore.
/// ⚠️ Entità separata e NON collegata a ParcelRecipient (Modulo 3):
/// due anagrafiche distinte anche se possono contenere nomi coincidenti.
model HostCompany {
  id   String @id @default(uuid()) @db.Uuid
  name String @unique

  /// Documento GDPR: UNO solo, non versionato (la sostituzione sovrascrive).
  /// Obbligatorio: una HostCompany non è utilizzabile in un check-in senza documento,
  /// e la creazione "al volo" da UI non si finalizza finché non è caricato.
  gdprDocumentKey        String   // chiave oggetto S3
  gdprDocumentUploadedAt DateTime

  checkIns CheckIn[]

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@map("host_companies")
}

/// Visitatore riutilizzabile: match per email (primario) o nome+cognome.
model Visitor {
  id        String  @id @default(uuid()) @db.Uuid
  firstName String
  lastName  String
  email     String?

  checkIns CheckIn[]

  createdAt DateTime @default(now())

  @@index([email])
  @@index([lastName, firstName])
  @@map("visitors")
}

model CheckIn {
  id String @id @default(uuid()) @db.Uuid

  branchId String @db.Uuid
  branch   Branch @relation(fields: [branchId], references: [id])

  visitorId String  @db.Uuid
  visitor   Visitor @relation(fields: [visitorId], references: [id])

  /// Azienda ospitante: obbligatoria per ogni check-in.
  hostCompanyId String      @db.Uuid
  hostCompany   HostCompany @relation(fields: [hostCompanyId], references: [id])

  distanceRange DistanceRange

  /// Foto documento: solo chiave S3. Nessun OCR/verifica; mai in galleria locale.
  documentPhotoKey String?

  /// Firma: SVG path su S3 (formato sorgente; PNG rasterizzato server-side per email).
  signatureKey String?

  checkedInAt     DateTime  @default(now())
  checkedOutAt    DateTime? // check-out manuale, NON obbligatorio
  gdprEmailSentAt DateTime? // invio GDPR al visitatore alla firma

  createdByUserId String? @db.Uuid
  createdBy       User?   @relation("CheckInCreatedBy", fields: [createdByUserId], references: [id])

  /// TTL: checkedInAt + 2 anni. Il job di retention purga record, foto e firma.
  purgeAfter DateTime

  @@index([branchId, checkedInAt])
  @@index([purgeAfter])
  @@map("check_ins")
}

// ─────────────────────────────────────────────────────────────
// MODULO 2 — PRENOTAZIONE PARCHEGGI
// ─────────────────────────────────────────────────────────────

model ParkingSpot {
  id       String @id @default(uuid()) @db.Uuid
  branchId String @db.Uuid
  branch   Branch @relation(fields: [branchId], references: [id])
  code     String // es. "P-01"

  /// Posto FISSO Manager: se valorizzato, il posto è invisibile e non prenotabile
  /// da altri, e resta bloccato anche in assenza del Manager (nessun rilascio).
  reservedForUserId String? @unique @db.Uuid
  reservedForUser   User?   @relation("ManagerFixedSpot", fields: [reservedForUserId], references: [id])

  bookings ParkingBooking[]

  @@unique([branchId, code])
  @@map("parking_spots")
}

model ParkingBooking {
  id String @id @default(uuid()) @db.Uuid

  spotId String      @db.Uuid
  spot   ParkingSpot @relation(fields: [spotId], references: [id])

  userId String @db.Uuid
  user   User   @relation(fields: [userId], references: [id])

  branchId String @db.Uuid
  branch   Branch @relation(fields: [branchId], references: [id])

  /// Giorno prenotato (solo data, senza ora).
  bookingDate DateTime @db.Date

  /// TTL: bookingDate + 7 giorni (dalla DATA PRENOTATA, non dalla creazione).
  purgeAfter DateTime

  createdAt DateTime @default(now())

  // ⚠️ REQUISITO CRITICO — concorrenza:
  // UNIQUE (posto, giorno): due transazioni concorrenti sullo stesso slot
  // non possono committare entrambe; la perdente riceve P2002 → HTTP 409.
  @@unique([spotId, bookingDate])
  // Limite di dominio: max 1 prenotazione a persona al giorno, garantito a DB.
  @@unique([userId, bookingDate])
  @@index([branchId, bookingDate])
  @@index([purgeAfter])
  @@map("parking_bookings")
}

// ─────────────────────────────────────────────────────────────
// MODULO 3 — PARCEL SERVICE
// ─────────────────────────────────────────────────────────────

/// Registro destinatari pacchi: COMPLETAMENTE INDIPENDENTE da Users e da
/// HostCompanies (nessuna FK verso di esse, per design — vedi PRD RF-C01).
/// Persona o azienda è distinzione solo concettuale: NESSUN campo "tipo" a DB.
model ParcelRecipient {
  id    String @id @default(uuid()) @db.Uuid
  name  String
  email String

  parcels Parcel[]

  createdAt DateTime @default(now())

  @@index([name])
  @@index([email])
  @@map("parcel_recipients")
}

model Parcel {
  id String @id @default(uuid()) @db.Uuid

  branchId String @db.Uuid
  branch   Branch @relation(fields: [branchId], references: [id])

  recipientId String          @db.Uuid
  recipient   ParcelRecipient @relation(fields: [recipientId], references: [id])

  /// Mittente: campo TESTUALE libero, non un'entità collegata.
  senderName String

  status ParcelStatus @default(IN_RECEPTION)

  notifiedAt     DateTime? // email di notifica riuscita → status NOTIFIED
  reminderSentAt DateTime? // sollecito a 7 giorni se non ritirato
  collectedAt    DateTime? // ritiro registrato → status COLLECTED

  /// TTL: valorizzato al ritiro (collectedAt + 7gg). La cancellazione forzata
  /// a 30gg dei pacchi mai ritirati è invece condizionata dal toggle di sede
  /// Branch.parcelForcedDeletionEnabled ed è gestita dal job di retention.
  purgeAfter DateTime?

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([branchId, status])
  @@index([createdAt])
  @@index([purgeAfter])
  @@map("parcels")
}

// ─────────────────────────────────────────────────────────────
// MODULO 4 — DESK BOOKING
// ─────────────────────────────────────────────────────────────

/// Scrivanie tutte equivalenti: nessuna caratteristica differenziante.
model Desk {
  id       String @id @default(uuid()) @db.Uuid
  branchId String @db.Uuid
  branch   Branch @relation(fields: [branchId], references: [id])
  code     String // es. "D-12"

  bookings DeskBooking[]

  @@unique([branchId, code])
  @@map("desks")
}

model DeskBooking {
  id String @id @default(uuid()) @db.Uuid

  deskId String @db.Uuid
  desk   Desk   @relation(fields: [deskId], references: [id])

  userId String @db.Uuid
  user   User   @relation(fields: [userId], references: [id])

  branchId String @db.Uuid
  branch   Branch @relation(fields: [branchId], references: [id])

  bookingDate DateTime @db.Date
  slot        DeskSlot

  /// TTL: bookingDate + 7 giorni (come parcheggi).
  purgeAfter DateTime

  createdAt DateTime @default(now())

  // UNIQUE su (scrivania, giorno, slot) blocca i duplicati esatti.
  // Il conflitto FULL_DAY ↔ MORNING/AFTERNOON non è esprimibile con un UNIQUE
  // semplice: è gestito in transazione SERIALIZABLE nel DeskBookingService
  // (verifica incrociata + insert atomica). Vedi src/modules/desks.
  @@unique([deskId, bookingDate, slot])
  // Max 1 prenotazione a persona al giorno, a prescindere dallo slot.
  @@unique([userId, bookingDate])
  @@index([branchId, bookingDate])
  @@index([purgeAfter])
  @@map("desk_bookings")
}

// ─────────────────────────────────────────────────────────────
// AUDIT TRAIL (immutabile, append-only)
// ─────────────────────────────────────────────────────────────

/// Audit trail per azioni sensibili (RF-S02). Retention ≥ 2 anni.
/// Immutabilità: l'applicazione non espone update/delete; in produzione
/// revocare UPDATE/DELETE sulla tabella al ruolo DB dell'applicazione.
model AuditLog {
  id String @id @default(uuid()) @db.Uuid

  actorUserId String? @db.Uuid
  actor       User?   @relation(fields: [actorUserId], references: [id])

  action     AuditAction
  entityType String // es. "User", "CheckIn", "Branch"
  entityId   String
  metadata   Json? // diff/contesto (mai dati sensibili in chiaro)

  createdAt DateTime @default(now())

  @@index([createdAt])
  @@index([actorUserId])
  @@index([entityType, entityId])
  @@map("audit_logs")
}

// ─────────────────────────────────────────────────────────────
// OUTBOX EMAIL (retry/backoff per notifiche pacchi e GDPR visitatori)
// ─────────────────────────────────────────────────────────────

model EmailJob {
  id            String    @id @default(uuid()) @db.Uuid
  toEmail       String
  template      String // es. "parcel-notification" | "parcel-reminder" | "visitor-gdpr"
  locale        String    @default("it") // i18n email: it | en | es
  payload       Json
  attempts      Int       @default(0)
  nextAttemptAt DateTime  @default(now())
  sentAt        DateTime?
  lastError     String?

  createdAt DateTime @default(now())

  @@index([sentAt, nextAttemptAt])
  @@map("email_jobs")
}
