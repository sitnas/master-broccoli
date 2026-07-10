// backend/src/jobs/jobs.module.ts
import { Module } from '@nestjs/common';
import { RetentionJob } from './retention.job';
import { ParcelReminderJob } from './parcel-reminder.job';
import { MailModule } from '../modules/mail/mail.module';

@Module({ imports: [MailModule], providers: [RetentionJob, ParcelReminderJob] })
export class JobsModule {}
