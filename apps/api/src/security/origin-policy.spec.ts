import { originPolicy } from './origin-policy';
import type { Request, Response, NextFunction } from 'express';

describe('origin policy', () => {
  const run = (headers: Record<string, string>, path = '/api/v1/auth/login') => {
    const next = jest.fn();
    const response = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    originPolicy('https://folio.example')({ method: 'POST', path, headers } as unknown as Request, response as unknown as Response, next as NextFunction);
    return { next, response };
  };
  it('rejects foreign browser origins, including with android label', () => {
    const r = run({ origin: 'https://evil.example', 'x-folio-client': 'android' });
    expect(r.response.status).toHaveBeenCalledWith(403); expect(r.next).not.toHaveBeenCalled();
  });
  it('does not exempt cookie requests, including an empty cookie header', () => {
    for (const cookie of ['folio_session=abc', '']) {
      const r = run({ cookie, 'x-folio-client': 'android' });
      expect(r.response.status).toHaveBeenCalledWith(403); expect(r.next).not.toHaveBeenCalled();
    }
  });
  it('allows only the specified native exception and normal same-origin requests', () => {
    expect(run({ 'x-folio-client': 'android' }).next).toHaveBeenCalled();
    expect(run({ origin: 'https://folio.example' }).next).toHaveBeenCalled();
    expect(run({}).response.status).toHaveBeenCalledWith(403);
    expect(run({ origin: 'https://folio.example', 'sec-fetch-site': 'cross-site' }).response.status).toHaveBeenCalledWith(403);
  });
  it('preserves the provider webhook exemption', () => {
    expect(run({}, '/api/v1/payments/webhooks/razorpay').next).toHaveBeenCalled();
  });
});
