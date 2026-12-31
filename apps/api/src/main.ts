import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import { TTPS_PLATFORM } from '@ttps/shared';
import { AppModule } from './app.module';
import { loadApiEnv } from './config/env';

async function bootstrap(): Promise<void> {
  const env = loadApiEnv();
  const isProd = env.NODE_ENV === 'production';
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  app.disable('x-powered-by');
  if (env.TRUST_PROXY > 0) {
    app.set('trust proxy', env.TRUST_PROXY);
  }

  app.use((req: Request, res: Response, next: NextFunction) => {
    const reqPath = req.path || req.url || '';
    const isMediaRoute = reqPath.startsWith('/media/files');
    const isDocsRoute = !isProd && process.env['ENABLE_API_DOCS'] === 'true' && reqPath.startsWith('/docs');
    const isPublicRead =
      req.method === 'GET' &&
      (isMediaRoute || reqPath.startsWith('/public/') || reqPath === '/districts');

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Cross-Origin-Resource-Policy', isMediaRoute ? 'cross-origin' : 'same-origin');

    if (isProd) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    if (!isDocsRoute) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
      );
    }

    if (!isPublicRead && !res.getHeader('Cache-Control')) {
      res.setHeader('Cache-Control', 'no-store');
    }

    next();
  });

  const allowedOrigins = env.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Authorization',
      'Content-Type',
      'Accept',
      'Accept-Language',
      'Cache-Control',
      'Idempotency-Key',
      'X-Idempotency-Key',
      'X-Request-Id',
      'X-Razorpay-Signature',
      'X-Razorpay-Event-Id',
      'X-Sandbox-Signature',
    ],
  });

  if (env.NODE_ENV !== 'production' && process.env['ENABLE_API_DOCS'] === 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle(`${TTPS_PLATFORM.shortName} API`)
      .setDescription(`${TTPS_PLATFORM.fullName} central backend API`)
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document);
  }

  const host = process.env['API_HOST'] ?? (isProd ? '127.0.0.1' : '0.0.0.0');
  await app.listen(env.API_PORT, host);
}

void bootstrap();
