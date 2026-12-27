import type { Request, Response, NextFunction } from 'express';

export function originPolicy(allowedOrigin: string) {
  return (request: Request, response: Response, next: NextFunction) => {
    if (request.method === 'POST' && request.path === '/api/v1/payments/webhooks/razorpay') return next();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
      const { origin, cookie, 'x-folio-client': client, 'sec-fetch-site': fetchSite } = request.headers;
      const android = client === 'android' && origin === undefined && cookie === undefined;
      if (!android && (origin !== allowedOrigin || fetchSite === 'cross-site')) {
        response.status(403).json({ statusCode: 403, message: 'Request origin is not allowed.' });
        return;
      }
    }
    next();
  };
}
