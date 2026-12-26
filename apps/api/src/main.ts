import 'reflect-metadata';
import path from 'node:path';
import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

import { NestFactory } from '@nestjs/core';
import compression from 'compression';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({ origin: true, credentials: true });
  app.use(compression());
  app.use(helmet({ contentSecurityPolicy: false }));

  const port = Number(process.env.API_PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  console.log(`✅ LIMS Hybrid API (${process.env.APP_MODE ?? 'edge'}) listening on http://localhost:${port}`);
}

bootstrap();
