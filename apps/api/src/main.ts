import 'reflect-metadata';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { Request, Response, NextFunction } from 'express';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true, rawBody: true });
  app.setGlobalPrefix('api/v1');
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'", 'https://checkout.razorpay.com'], connectSrc: ["'self'", 'https://*.razorpay.com'], frameSrc: ["'self'", 'https://*.razorpay.com'], imgSrc: ["'self'", 'data:', 'https://*.razorpay.com'], baseUri: ["'self'"], frameAncestors: ["'none'"], objectSrc: ["'none'"] } } }));
  const allowedOrigin = new URL(process.env.WEB_URL ?? 'http://localhost:3000').origin;
  // Cookie-authenticated browser mutations must originate from the configured FOLIO web origin.
  app.use((request: Request, response: Response, next: NextFunction) => {
    // Provider webhooks do not carry browser Origin headers; their authenticity is checked with HMAC over raw bytes.
    if (request.method === 'POST' && request.path === '/api/v1/payments/webhooks/razorpay') { next(); return; }
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
      const origin = request.headers.origin;
      const fetchSite = request.headers['sec-fetch-site'];
      if (origin !== allowedOrigin || fetchSite === 'cross-site') { response.status(403).json({ statusCode: 403, message: 'Request origin is not allowed.' }); return; }
    }
    next();
  });
  app.use(cookieParser());
  app.enableCors({ origin: allowedOrigin, credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Folio-Reader-Token'], exposedHeaders: ['ETag', 'X-Folio-Asset-Title'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
}
void bootstrap();
