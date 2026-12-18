import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { loadApiEnv } from '../config/env';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GoogleTokenVerifier } from './google-token.verifier';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RbacGuard } from './guards/rbac.guard';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => {
        const env = loadApiEnv();
        return {
          secret: env.JWT_ACCESS_SECRET,
          signOptions: { expiresIn: env.JWT_ACCESS_TTL_SECONDS, algorithm: 'HS256' },
          verifyOptions: { algorithms: ['HS256'] },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, GoogleTokenVerifier, JwtAuthGuard, RbacGuard],
  exports: [AuthService, JwtModule, JwtAuthGuard, RbacGuard],
})
export class AuthModule {}
