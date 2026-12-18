import { ExecutionContext, SetMetadata, createParamDecorator } from '@nestjs/common';
import { RoleCode } from '@ttps/shared';
import { AuthenticatedUser } from './auth.types';

export const IS_PUBLIC_KEY = 'auth:isPublic';
export const IS_AUTHENTICATED_KEY = 'auth:isAuthenticated';
export const ROLES_KEY = 'auth:roles';
export const PERMISSIONS_KEY = 'auth:permissions';
export const REQUIRE_MFA_KEY = 'auth:requireMfa';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const Authenticated = () => SetMetadata(IS_AUTHENTICATED_KEY, true);
export const RequireRoles = (...roles: RoleCode[]) => SetMetadata(ROLES_KEY, roles);
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
export const RequireMfa = () => SetMetadata(REQUIRE_MFA_KEY, true);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest<{ user: AuthenticatedUser }>();
    return request.user;
  }
);
