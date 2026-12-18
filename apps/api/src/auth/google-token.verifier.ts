import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { loadApiEnv } from '../config/env';

export interface VerifiedGoogleProfile {
  googleId: string;
  email: string;
  emailVerified: boolean;
  fullName: string | null;
}

@Injectable()
export class GoogleTokenVerifier {
  private readonly client = new OAuth2Client();

  async verifyIdToken(idToken: string): Promise<VerifiedGoogleProfile> {
    const env = loadApiEnv();
    if (!env.GOOGLE_CLIENT_ID) {
      throw new ServiceUnavailableException({
        code: 'GOOGLE_AUTH_NOT_CONFIGURED',
        message: 'Google Sign-In is not configured on this server',
      });
    }

    const ticket = await this.client
      .verifyIdToken({
        idToken,
        audience: env.GOOGLE_CLIENT_ID,
      })
      .catch(() => null);

    const payload = ticket?.getPayload();
    if (!payload?.sub || !payload.email) {
      throw new UnauthorizedException({
        code: 'INVALID_GOOGLE_TOKEN',
        message: 'Google ID token could not be verified',
      });
    }

    return {
      googleId: payload.sub,
      email: payload.email.toLowerCase(),
      emailVerified: Boolean(payload.email_verified),
      fullName: payload.name ?? null,
    };
  }
}
