import { Body, Controller, Delete, Get, HttpCode, Inject, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  AcceptInviteRequest,
  acceptInviteRequestSchema,
  ChangePasswordRequest,
  changePasswordSchema,
  DeleteAccountRequest,
  deleteAccountSchema,
  DisableMfaRequest,
  disableMfaSchema,
  EmailVerificationConfirmRequest,
  emailVerificationConfirmSchema,
  EmailVerificationRequest,
  emailVerificationRequestSchema,
  GoogleLoginRequest,
  googleLoginRequestSchema,
  LoginRequest,
  loginRequestSchema,
  PasswordResetConfirmRequest,
  passwordResetConfirmSchema,
  PasswordResetRequest,
  passwordResetRequestSchema,
  RefreshTokenRequest,
  refreshTokenRequestSchema,
  RegisterRequest,
  registerRequestSchema,
  TotpCodeRequest,
  totpCodeSchema,
  UpdateLocaleRequest,
  updateLocaleSchema,
} from '@ttps/shared';
import type { Request } from 'express';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AuthService, RequestMeta } from './auth.service';
import type { AuthenticatedUser } from './auth.types';
import { Authenticated, CurrentUser, Public } from './decorators';

function extractMeta(req: Request): RequestMeta {
  return {
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  };
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('register')
  @ApiOperation({ summary: 'Register a Customer or Farmer account' })
  register(
    @Body(new ZodValidationPipe(registerRequestSchema)) dto: RegisterRequest,
    @Req() req: Request
  ) {
    return this.authService.register(dto, extractMeta(req));
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Login with email/phone and password (+ TOTP if MFA enabled)' })
  login(@Body(new ZodValidationPipe(loginRequestSchema)) dto: LoginRequest, @Req() req: Request) {
    return this.authService.login(dto, extractMeta(req));
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('google')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in with a verified Google ID token' })
  googleLogin(
    @Body(new ZodValidationPipe(googleLoginRequestSchema)) dto: GoogleLoginRequest,
    @Req() req: Request
  ) {
    return this.authService.googleLogin(dto, extractMeta(req));
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate refresh token and issue a new access token' })
  refresh(
    @Body(new ZodValidationPipe(refreshTokenRequestSchema)) dto: RefreshTokenRequest,
    @Req() req: Request
  ) {
    return this.authService.refresh(dto, extractMeta(req));
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('invite/accept')
  @HttpCode(200)
  @ApiOperation({ summary: 'Accept a staff/admin/partner invitation token' })
  acceptInvite(
    @Body(new ZodValidationPipe(acceptInviteRequestSchema)) dto: AcceptInviteRequest,
    @Req() req: Request
  ) {
    return this.authService.acceptInvite(dto, extractMeta(req));
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('password-reset/request')
  @HttpCode(200)
  @ApiOperation({ summary: 'Request an email password reset token' })
  requestPasswordReset(
    @Body(new ZodValidationPipe(passwordResetRequestSchema)) dto: PasswordResetRequest
  ) {
    return this.authService.requestPasswordReset(dto);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('password-reset/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reset password using a valid email reset token' })
  confirmPasswordReset(
    @Body(new ZodValidationPipe(passwordResetConfirmSchema)) dto: PasswordResetConfirmRequest,
    @Req() req: Request
  ) {
    return this.authService.confirmPasswordReset(dto, extractMeta(req));
  }

  @Authenticated()
  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke the current session' })
  logout(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.logout(user.sessionId);
  }

  @Authenticated()
  @ApiBearerAuth()
  @Post('logout-all')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke all active sessions across all devices for this account' })
  logoutAll(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.authService.logoutAll(user.userId, extractMeta(req));
  }

  @Authenticated()
  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('change-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Change password with current password check and revoke other sessions' })
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(changePasswordSchema)) dto: ChangePasswordRequest,
    @Req() req: Request
  ) {
    return this.authService.changePassword(user, dto, extractMeta(req));
  }

  @Authenticated()
  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Return the authenticated user context' })
  me(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }

  @Authenticated()
  @ApiBearerAuth()
  @Patch('me/locale')
  @ApiOperation({ summary: 'Update authenticated user preferred language (en or ta)' })
  updateLocale(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateLocaleSchema)) dto: UpdateLocaleRequest
  ) {
    return this.authService.updatePreferredLocale(user.userId, dto.locale);
  }

  @Authenticated()
  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Delete('me')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Permanently delete and anonymize the authenticated user account (Play Store compliance)',
  })
  deleteOwnAccount(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(deleteAccountSchema)) dto: DeleteAccountRequest,
    @Req() req: Request
  ) {
    return this.authService.deleteOwnAccount(user, dto, extractMeta(req));
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Post('email-verification/request')
  @HttpCode(200)
  @ApiOperation({ summary: 'Request a verification email without disclosing account existence' })
  requestEmailVerification(
    @Body(new ZodValidationPipe(emailVerificationRequestSchema)) dto: EmailVerificationRequest,
    @Req() req: Request
  ) {
    return this.authService.requestEmailVerification({ dto, meta: extractMeta(req) });
  }

  @Authenticated()
  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('email-verification/resend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resend verification email for the currently signed-in account' })
  resendEmailVerification(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.authService.requestEmailVerification({
      userId: user.userId,
      meta: extractMeta(req),
    });
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('email-verification/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Confirm email address using a single-use verification token' })
  confirmEmailVerification(
    @Body(new ZodValidationPipe(emailVerificationConfirmSchema)) dto: EmailVerificationConfirmRequest,
    @Req() req: Request
  ) {
    return this.authService.confirmEmailVerification(dto, extractMeta(req));
  }

  @Authenticated()
  @ApiBearerAuth()
  @Post('mfa/setup')
  @ApiOperation({ summary: 'Generate TOTP secret and otpauth URI for the current user' })
  setupMfa(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.setupMfa(user);
  }

  @Authenticated()
  @ApiBearerAuth()
  @Post('mfa/enable')
  @HttpCode(200)
  @ApiOperation({ summary: 'Verify TOTP code to enable MFA and mark current session verified' })
  enableMfa(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(totpCodeSchema)) dto: TotpCodeRequest,
    @Req() req: Request
  ) {
    return this.authService.enableMfa(user.userId, user.sessionId, dto.code, extractMeta(req));
  }

  @Authenticated()
  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('mfa/disable')
  @HttpCode(200)
  @ApiOperation({ summary: 'Disable TOTP MFA after verifying password and current TOTP code' })
  disableMfa(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(disableMfaSchema)) dto: DisableMfaRequest,
    @Req() req: Request
  ) {
    return this.authService.disableMfa(user, dto, extractMeta(req));
  }
}
