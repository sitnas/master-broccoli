// backend/src/app.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { validateEnv } from './core/config/env.validation';
import { PrismaModule } from './core/prisma/prisma.module';
import { PermissionsModule } from './core/permissions/permissions.module';
import { AuditModule } from './core/audit/audit.module';
import { S3Module } from './core/s3/s3.module';
import { AuthModule } from './modules/auth/auth.module';
import { ExternalEmployeesModule } from './modules/external-employees/external-employees.module';
import { UsersModule } from './modules/users/users.module';
import { BranchesModule } from './modules/branches/branches.module';
import { HostCompaniesModule } from './modules/host-companies/host-companies.module';
import { ReceptionModule } from './modules/reception/reception.module';
import { ParkingModule } from './modules/parking/parking.module';
import { ParcelsModule } from './modules/parcels/parcels.module';
import { DesksModule } from './modules/desks/desks.module';
import { MailModule } from './modules/mail/mail.module';
import { JobsModule } from './jobs/jobs.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    ScheduleModule.forRoot(),
    PrismaModule,
    PermissionsModule,
    AuditModule,
    S3Module,
    MailModule,
    AuthModule,
    ExternalEmployeesModule,
    UsersModule,
    BranchesModule,
    HostCompaniesModule,
    ReceptionModule,
    ParkingModule,
    ParcelsModule,
    DesksModule,
    JobsModule,
  ],
})
export class AppModule {}
