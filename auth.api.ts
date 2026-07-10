// backend/src/main.ts
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api/v1');
  // whitelist+transform: i DTO sono l'unico contratto d'ingresso valido.
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.enableCors(); // restringere gli origin in produzione via env
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
