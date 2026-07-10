// backend/prisma/seed.ts
// Seed di sviluppo: permessi di default + DATI DEMO per provare subito l'app.
// Credenziali demo (SOLO sviluppo):
//   Super Admin : admin@workhub.local    / Admin123!
//   Manager     : manager@workhub.local  / Manager123!
//   Receptionist: reception@workhub.local/ Reception123!
//   Employee    : employee@workhub.local / Employee123!
import { PrismaClient, Role, ModuleKey, PermissionAction } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const { ADMIN, MANAGER, EMPLOYEE, RECEPTIONIST } = Role;
const { RECEPTION, PARKING, PARCELS, DESKS } = ModuleKey;
const { VIEW, CREATE, UPDATE, DELETE, MANAGE } = PermissionAction;

type Grant = [Role, ModuleKey, PermissionAction];

const DEFAULT_GRANTS: Grant[] = [
  ...[RECEPTION, PARKING, PARCELS, DESKS].flatMap((m) =>
    [VIEW, CREATE, UPDATE, DELETE, MANAGE].map((a): Grant => [ADMIN, m, a]),
  ),
  ...[RECEPTION, PARCELS].flatMap((m) =>
    [VIEW, CREATE, UPDATE, DELETE].map((a): Grant => [RECEPTIONIST, m, a]),
  ),
  [RECEPTIONIST, PARKING, VIEW], [RECEPTIONIST, PARKING, CREATE], [RECEPTIONIST, PARKING, DELETE],
  [RECEPTIONIST, DESKS, VIEW], [RECEPTIONIST, DESKS, CREATE], [RECEPTIONIST, DESKS, DELETE],
  [EMPLOYEE, PARKING, VIEW], [EMPLOYEE, PARKING, CREATE], [EMPLOYEE, PARKING, DELETE],
  [EMPLOYEE, DESKS, VIEW], [EMPLOYEE, DESKS, CREATE], [EMPLOYEE, DESKS, DELETE],
  [MANAGER, PARKING, VIEW],
  [MANAGER, DESKS, VIEW], [MANAGER, DESKS, CREATE], [MANAGER, DESKS, DELETE],
];

async function main(): Promise<void> {
  // 1. Permessi di default (poi modificabili da UI)
  for (const [role, module, action] of DEFAULT_GRANTS) {
    await prisma.rolePermission.upsert({
      where: { role_module_action: { role, module, action } },
      update: { allowed: true },
      create: { role, module, action, allowed: true },
    });
  }
  console.log(`✓ Permessi: ${DEFAULT_GRANTS.length} grant`);

  // 2. Sede demo con tutti i moduli attivi
  const branch = await prisma.branch.upsert({
    where: { name: 'Milano Centro' },
    update: {},
    create: {
      name: 'Milano Centro',
      modulesEnabled: [RECEPTION, PARKING, PARCELS, DESKS],
      parcelForcedDeletionEnabled: true,
    },
  });
  console.log(`✓ Sede: ${branch.name}`);

  // 3. Utenti demo (uno per ruolo; l'admin è anche Super Admin)
  const demoUsers = [
    { ext: 'SEED-ADMIN', first: 'Ada', last: 'Amministratore', email: 'admin@workhub.local', pass: 'Admin123!', role: ADMIN, superAdmin: true },
    { ext: 'SEED-MANAGER', first: 'Mario', last: 'Manager', email: 'manager@workhub.local', pass: 'Manager123!', role: MANAGER, superAdmin: false },
    { ext: 'SEED-RECEPTION', first: 'Rita', last: 'Reception', email: 'reception@workhub.local', pass: 'Reception123!', role: RECEPTIONIST, superAdmin: false },
    { ext: 'SEED-EMPLOYEE', first: 'Elio', last: 'Impiegato', email: 'employee@workhub.local', pass: 'Employee123!', role: EMPLOYEE, superAdmin: false },
  ];
  const users: Record<string, string> = {};
  for (const u of demoUsers) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        externalEmployeeId: u.ext,
        firstName: u.first,
        lastName: u.last,
        email: u.email,
        passwordHash: await bcrypt.hash(u.pass, 12),
        role: u.role,
        isSuperAdmin: u.superAdmin,
        branchId: branch.id,
      },
    });
    users[u.role] = user.id;
    console.log(`✓ Utente: ${u.email} / ${u.pass} (${u.role}${u.superAdmin ? ' + SuperAdmin' : ''})`);
  }

  // 4. Posti parcheggio: P-01 fisso del Manager, P-02..P-05 pool pubblico
  const spotCodes = ['P-01', 'P-02', 'P-03', 'P-04', 'P-05'];
  for (const code of spotCodes) {
    await prisma.parkingSpot.upsert({
      where: { branchId_code: { branchId: branch.id, code } },
      update: {},
      create: {
        branchId: branch.id,
        code,
        reservedForUserId: code === 'P-01' ? users[MANAGER] : null,
      },
    });
  }
  console.log('✓ Parcheggi: P-01 (fisso Manager) + P-02..P-05 (pool)');

  // 5. Scrivanie
  for (const code of ['D-01', 'D-02', 'D-03']) {
    await prisma.desk.upsert({
      where: { branchId_code: { branchId: branch.id, code } },
      update: {},
      create: { branchId: branch.id, code },
    });
  }
  console.log('✓ Scrivanie: D-01..D-03');

  // 6. HostCompany demo (con chiave GDPR placeholder: caricare un PDF vero
  //    da UI per testare l'email al visitatore con allegato)
  await prisma.hostCompany.upsert({
    where: { name: 'Gruppo Demo S.p.A.' },
    update: {},
    create: {
      name: 'Gruppo Demo S.p.A.',
      gdprDocumentKey: 'gdpr-documents/seed-placeholder.pdf',
      gdprDocumentUploadedAt: new Date(),
    },
  });
  console.log('✓ HostCompany: Gruppo Demo S.p.A.');

  console.log('\nSeed completato. Login demo: admin@workhub.local / Admin123!');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
