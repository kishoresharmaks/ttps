import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AdminIssuePasswordResetRequest,
  adminIssuePasswordResetSchema,
  AdminUpdateUserStatusRequest,
  adminUpdateUserStatusSchema,
  AdminUsersQuery,
  adminUsersQuerySchema,
  CreateInviteRequest,
  createInviteRequestSchema,
  SuspendUserRequest,
  suspendUserRequestSchema,
} from '@ttps/shared';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, RequireMfa, RequirePermissions, RequireRoles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';

@ApiTags('portals')
@ApiBearerAuth()
@Controller()
export class RoleBoundariesController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @RequireRoles('CUSTOMER')
  @Get('customer/me')
  @ApiOperation({ summary: 'Customer role boundary check' })
  getCustomerContext(@CurrentUser() user: AuthenticatedUser) {
    return { portal: 'customer', userId: user.userId, roles: user.roles };
  }

  @RequireRoles('FARMER')
  @Get('farmer/me')
  @ApiOperation({ summary: 'Farmer role boundary check' })
  getFarmerContext(@CurrentUser() user: AuthenticatedUser) {
    return { portal: 'farmer', userId: user.userId, roles: user.roles };
  }

  @RequireRoles('DDDP')
  @Get('dddp/me')
  @ApiOperation({ summary: 'DDDP role boundary check' })
  getDddpContext(@CurrentUser() user: AuthenticatedUser) {
    return { portal: 'dddp', userId: user.userId, roles: user.roles };
  }

  @RequireRoles('FRANCHISE_PARTNER')
  @Get('franchise/me')
  @ApiOperation({ summary: 'Franchise Partner role boundary check' })
  getFranchiseContext(@CurrentUser() user: AuthenticatedUser) {
    return { portal: 'franchise', userId: user.userId, roles: user.roles };
  }

  @RequireRoles('INDEPENDENT_PARTNER')
  @Get('partner/me')
  @ApiOperation({ summary: 'Independent Network Partner role boundary check' })
  getPartnerContext(@CurrentUser() user: AuthenticatedUser) {
    return { portal: 'independent_partner', userId: user.userId, roles: user.roles };
  }

  @RequireRoles('STAFF')
  @RequireMfa()
  @Get('staff/me')
  @ApiOperation({ summary: 'Staff/Operations role boundary check (MFA required)' })
  getStaffContext(@CurrentUser() user: AuthenticatedUser) {
    return {
      portal: 'staff',
      userId: user.userId,
      roles: user.roles,
      districtScopes: user.districtScopes,
    };
  }

  @RequireRoles('ADMIN')
  @RequireMfa()
  @Get('admin/me')
  @ApiOperation({ summary: 'Admin role boundary check (MFA required)' })
  getAdminContext(@CurrentUser() user: AuthenticatedUser) {
    return { portal: 'admin', userId: user.userId, roles: user.roles };
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('user.manage')
  @RequireMfa()
  @Post('admin/invites')
  @ApiOperation({ summary: 'Create an invite for Staff, Admin, DDDP, or Partner roles' })
  createInvite(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createInviteRequestSchema)) dto: CreateInviteRequest,
    @Req() req: Request
  ) {
    return this.authService.createInvite(actor, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('user.manage')
  @RequireMfa()
  @Post('admin/invites/:id/revoke')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke a pending role invitation token' })
  revokeInvite(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) inviteId: string,
    @Req() req: Request
  ) {
    return this.authService.revokeInvite(actor, inviteId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('user.manage')
  @RequireMfa()
  @Get('admin/users')
  @ApiOperation({ summary: 'List platform users and pending invites across roles (Admin)' })
  listUsers(@Query(new ZodValidationPipe(adminUsersQuerySchema)) query: AdminUsersQuery) {
    return this.authService.listUsersForAdmin(query);
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('user.manage')
  @RequireMfa()
  @Patch('admin/users/:id/status')
  @ApiOperation({ summary: 'Update user status (ACTIVE | SUSPENDED | INACTIVE) with audit reason' })
  updateUserStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) targetUserId: string,
    @Body(new ZodValidationPipe(adminUpdateUserStatusSchema)) dto: AdminUpdateUserStatusRequest,
    @Req() req: Request
  ) {
    return this.authService.updateUserStatus(actor, targetUserId, dto.status, dto.reason, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('user.manage')
  @RequireMfa()
  @Post('admin/users/:id/reset-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Issue an audited 1-time password reset token for an active user' })
  issuePasswordReset(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) targetUserId: string,
    @Body(new ZodValidationPipe(adminIssuePasswordResetSchema)) dto: AdminIssuePasswordResetRequest,
    @Req() req: Request
  ) {
    return this.authService.adminIssuePasswordReset(actor, targetUserId, dto.reason, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('user.manage')
  @RequireMfa()
  @Post('admin/users/:id/suspend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Suspend a user account and revoke all active sessions' })
  suspendUser(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) targetUserId: string,
    @Body(new ZodValidationPipe(suspendUserRequestSchema)) dto: SuspendUserRequest,
    @Req() req: Request
  ) {
    return this.authService.suspendUser(actor, targetUserId, dto.reason, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
