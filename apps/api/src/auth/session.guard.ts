import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { AuthService } from './auth.service';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authorization = request.headers?.authorization;
    // Explicit bearer credentials take precedence; malformed headers fail closed.
    const token = authorization === undefined
      ? request.cookies?.['folio_session']
      : (typeof authorization === 'string' ? /^Bearer ([A-Za-z0-9_-]+)$/i.exec(authorization)?.[1] : undefined);
    const user = await this.auth.authenticate(token);
    request.user = { id: user.id, email: user.email, roles: user.roles };
    request.sessionId = user.sessionId;
    return true;
  }
}
