
import type { NextFunction, Request, Response } from 'express';

export class WopiHeadersMiddleware {
  use = (
    request: Request,
    response: Response,
    next: NextFunction,
  ) => {
    if (request.path.startsWith('/wopi/files/')) {
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('Referrer-Policy', 'no-referrer');
      response.setHeader('X-Content-Type-Options', 'nosniff');
    }

    next();
  };
}
