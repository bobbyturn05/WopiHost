
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as express from 'express';
import { WopiHeadersMiddleware } from './wopi-headers.middleware';

export function configureHttp(app: INestApplication) {
  const config = app.get(ConfigService);
  const expressApp = app.getHttpAdapter().getInstance();

  expressApp.use(new WopiHeadersMiddleware().use);

  expressApp.use('/wopi/files', express.raw({
    type: (request: express.Request) =>
      request.method === 'POST' &&
      request.path.endsWith('/contents') &&
      Boolean(request.is('application/octet-stream')),
    limit: config.get<number>('wopi.maxFileSizeBytes', 52428800),
  }));

  expressApp.use(express.json({ limit: '1mb' }));
  expressApp.use(express.urlencoded({ extended: true, limit: '1mb' }));

  expressApp.use(((error, request, response, next) => {
    const status =
      typeof error === 'object' &&
      error !== null &&
      'status' in error
        ? error.status
        : undefined;

    if (
      request.originalUrl.split('?', 1)[0].startsWith('/wopi/files/') &&
      status === 413
    ) {
      response.status(413).send(
        'Document exceeds the configured WOPI file-size limit',
      );
      return;
    }

    next(error);
  }) satisfies express.ErrorRequestHandler);
}
