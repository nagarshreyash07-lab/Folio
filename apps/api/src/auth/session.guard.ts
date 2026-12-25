import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { AuthService } from './auth.service';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const token = request.cookies?.['folio_session'];
    const user = await this.auth.authenticate(token);
    request.user = { id: user.id, email: user.email, roles: user.roles };
    request.sessionId = user.sessionId;
    return true;
  }
}
