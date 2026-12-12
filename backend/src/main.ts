import 'reflect-metadata';
import 'dotenv/config';
import { existsSync, readFileSync } from 'fs';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '@/app.module';
import { STORAGE } from '@/storage';
import type { FileStorage } from '@/storage';
import {
  isMediaRequestAllowed,
  mediaContentType,
  safeMediaFilename,
} from '@/common/utils/media.util';

// CORS origins are a separate secret file under BOOKING_SECRETS_DIR, mounted
// by Compose at /run/secrets/cors_origins. Read it before Nest creates the
// modules so both the HTTP server and the Socket.IO gateway see the value.
const corsSecretFile =
  process.env.CORS_ORIGINS_FILE || '/run/secrets/cors_origins';
try {
  if (existsSync(corsSecretFile)) {
    const fileOrigins = readFileSync(corsSecretFile, 'utf8').trim();
    if (fileOrigins) process.env.CORS_ORIGINS = fileOrigins;
  }
} catch {
  // Keep the environment value loaded from the app secret as a fallback.
}

async function bootstrap() {
  const isProduction = process.env.NODE_ENV === 'production';
  if (
    isProduction &&
    (!process.env.JWT_SECRET ||
      process.env.JWT_SECRET.length < 32 ||
      process.env.JWT_SECRET.includes('change-me'))
  ) {
    throw new Error('JWT_SECRET must be a strong random secret in production');
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });

  const corsOrigins = (process.env.CORS_ORIGINS || 'http://localhost:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (corsOrigins.includes('*')) {
    throw new Error(
      'CORS_ORIGINS must not contain * when credentials are enabled; list the exact frontend origins instead',
    );
  }

  app.use(
    helmet({
      // Allow the browser to load images from /uploads when the page is on a different origin
      // (frontend :3000 ← backend :4000). The CORP=same-origin default blocks images.
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());
  app.getHttpAdapter().getInstance().set('trust proxy', 1);

  // Media files are served by the application (not by a static directory) so
  // we can enforce hotlink protection and hide the physical storage layout.
  const storage = app.get<FileStorage>(STORAGE);
  app.use(
    '/uploads',
    async (req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();

      try {
        const key = decodeURIComponent(req.path.replace(/^\/+/, ''));
        if (
          !key ||
          key.endsWith('/') ||
          key.includes('..') ||
          key.includes('\0')
        ) {
          return res.status(404).end();
        }

        if (
          !isMediaRequestAllowed(
            req.get('referer'),
            req.get('host'),
            req.get('user-agent'),
          )
        ) {
          res.setHeader('Cache-Control', 'no-store');
          return res.status(403).json({ message: 'Hotlinking is not allowed' });
        }

        const file = await storage.read(key);
        if (!file) return res.status(404).end();

        res.setHeader('Content-Type', mediaContentType(key, file.contentType));
        res.setHeader('Content-Length', String(file.buffer.length));
        res.setHeader(
          'Content-Disposition',
          `inline; filename="${safeMediaFilename(key)}"`,
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Cache-Control', 'public, max-age=604800');
        res.setHeader('X-Robots-Tag', 'noindex');

        if (req.method === 'HEAD') return res.end();
        return res.send(file.buffer);
      } catch {
        return res.status(404).end();
      }
    },
  );

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });
  app.setGlobalPrefix('api');
  app.useBodyParser('json', { limit: '15mb' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  const port = Number(process.env.PORT || 4000);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`🚀 Backend running on http://localhost:${port}/api`);
}
bootstrap();
