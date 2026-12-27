import { BadRequestException, Body, Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ResendVerificationDto } from './dto/resend-verification.dto';
import { SessionGuard } from './session.guard';
import { AuthRateLimitGuard } from '../security/auth-rate-limit.guard';

const cookieOptions = (expires?: Date) => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', ...(expires ? { expires } : {}) });

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  @Post('register') @UseGuards(AuthRateLimitGuard) register(@Body() dto: RegisterDto) { return this.auth.register(dto); }
  @Post('verify-email') @UseGuards(AuthRateLimitGuard) verifyEmail(@Body() dto: VerifyEmailDto) { return this.auth.verifyEmail(dto.token); }
  @Post('verify-email/resend') @UseGuards(AuthRateLimitGuard) resendVerification(@Body() dto: ResendVerificationDto) { return this.auth.resendVerification(dto.email); }
  @Post('password/forgot') @UseGuards(AuthRateLimitGuard) forgotPassword(@Body() dto: ForgotPasswordDto) { return this.auth.requestPasswordReset(dto.email); }
  @Post('password/reset') @UseGuards(AuthRateLimitGuard) resetPassword(@Body() dto: ResetPasswordDto) { return this.auth.resetPassword(dto.token, dto.password); }
  @Post('login') @UseGuards(AuthRateLimitGuard) async login(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const request = response.req;
    const result = await this.auth.login(dto, { userAgent: request.headers['user-agent'], ip: request.ip });
    response.cookie('folio_session', result.token, cookieOptions(result.expiresAt));
    return { user: result.user, expiresAt: result.expiresAt };
  }
  @Post('mobile/login') @UseGuards(AuthRateLimitGuard) async mobileLogin(@Body() dto: LoginDto, @Req() request: Request) {
    const result = await this.auth.login(dto, { userAgent: 'FOLIO Android', ip: request.ip });
    return { token: result.token, expiresAt: result.expiresAt, user: result.user };
  }
  @Post('logout') @UseGuards(SessionGuard) async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(request.sessionId);
    response.clearCookie('folio_session', cookieOptions());
    return { message: 'Signed out.' };
  }
  @Get('me') @UseGuards(SessionGuard) me(@Req() request: Request) { return { user: request.user }; }

  @Get('sessions') @UseGuards(SessionGuard) sessions(@Req() request: Request) {
    return this.auth.listSessions(request.user!.id, request.sessionId!);
  }

  @Post('sessions/revoke-others') @UseGuards(SessionGuard) revokeOtherSessions(@Req() request: Request) {
    return this.auth.revokeOtherSessions(request.user!.id, request.sessionId!);
  }

  @Post('sessions/:sessionId/revoke') @UseGuards(SessionGuard) revokeSession(@Req() request: Request) {
    const sessionId = request.params.sessionId;
    if (typeof sessionId !== 'string') throw new BadRequestException('sessionId is required');
    return this.auth.revokeSession(request.user!.id, sessionId);
  }
}
