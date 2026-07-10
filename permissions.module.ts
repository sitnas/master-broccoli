// backend/src/modules/mail/mail.transport.ts
// Trasporto SMTP concreto (nodemailer) + rendering template per locale.
// I template vivono in src/modules/mail/templates/<template>.<locale>.hbs;
// fallback a .it.hbs se la variante di lingua non esiste.
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import * as Handlebars from 'handlebars';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const SUBJECTS: Record<string, Record<string, string>> = {
  'parcel-notification': {
    it: 'Hai ricevuto un pacco in reception',
    en: 'A parcel is waiting for you at reception',
    es: 'Tienes un paquete en recepción',
  },
  'parcel-reminder': {
    it: 'Promemoria: pacco in giacenza in reception',
    en: 'Reminder: your parcel is still at reception',
    es: 'Recordatorio: tu paquete sigue en recepción',
  },
  'visitor-gdpr': {
    it: 'Informativa privacy della tua visita',
    en: 'Privacy notice for your visit',
    es: 'Información de privacidad de tu visita',
  },
};

@Injectable()
export class MailTransport {
  private readonly transporter: Transporter;
  private readonly from: string;
  private readonly templateCache = new Map<string, Handlebars.TemplateDelegate>();

  constructor(config: ConfigService) {
    this.transporter = nodemailer.createTransport(config.getOrThrow<string>('SMTP_URL'));
    this.from = config.getOrThrow<string>('MAIL_FROM');
  }

  async send(to: string, template: string, locale: string, payload: unknown): Promise<void> {
    const html = await this.render(template, locale, payload);
    const subject = SUBJECTS[template]?.[locale] ?? SUBJECTS[template]?.it ?? template;
    await this.transporter.sendMail({ from: this.from, to, subject, html });
  }

  private async render(template: string, locale: string, payload: unknown): Promise<string> {
    const cacheKey = `${template}.${locale}`;
    let compiled = this.templateCache.get(cacheKey);
    if (!compiled) {
      const dir = join(__dirname, 'templates');
      let source: string;
      try {
        source = await readFile(join(dir, `${template}.${locale}.hbs`), 'utf8');
      } catch {
        source = await readFile(join(dir, `${template}.it.hbs`), 'utf8'); // fallback IT
      }
      compiled = Handlebars.compile(source);
      this.templateCache.set(cacheKey, compiled);
    }
    return compiled(payload);
  }
}
