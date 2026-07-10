// backend/src/core/config/env.validation.ts
// Validazione env all'avvio: il processo NON parte con configurazione incompleta.
// S3_ENDPOINT è opzionale: valorizzato in dev punta a MinIO locale; assente in
// produzione usa AWS S3 reale. Il codice resta identico nei due casi (RNF-05).
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().url(),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('30d'),
  AWS_REGION: z.string(),
  AWS_S3_BUCKET: z.string(),
  AWS_ACCESS_KEY_ID: z.string(),
  AWS_SECRET_ACCESS_KEY: z.string(),
  S3_ENDPOINT: z.string().url().optional(), // dev: http://localhost:9000 (MinIO)
  S3_PRESIGN_TTL_SECONDS: z.coerce.number().default(300),
  SMTP_URL: z.string(),
  MAIL_FROM: z.string().email(),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    throw new Error(`Configurazione ambiente non valida:\n${parsed.error.toString()}`);
  }
  return parsed.data;
}
