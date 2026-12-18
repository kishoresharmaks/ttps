import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { AuthenticatedUser } from '../auth/auth.types';
import { RbacGuard } from '../auth/guards/rbac.guard';
import {
  AdminFeatureSettingsController,
  FinanceController,
  OwnerMarketplaceController,
} from './marketplace.controller';

function makeContext(
  controllerClass: object,
  handler: object,
  user: AuthenticatedUser
): ExecutionContext {
  return {
    getClass: () => controllerClass,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('Finance & Settings RBAC permission enforcement', () => {
  const guard = new RbacGuard(new Reflector());

  const readOnlyAdmin: AuthenticatedUser = {
    userId: 'u-read',
    sessionId: 's-read',
    email: 'read@ttps.local',
    phone: null,
    fullName: 'Finance Reader',
    roles: ['ADMIN'],
    permissions: ['finance.read'],
    districtScopes: [],
    mfaEnabled: true,
    mfaVerified: true,
    preferredLocale: 'en',
  };

  const commercialAdmin: AuthenticatedUser = {
    userId: 'u-comm',
    sessionId: 's-comm',
    email: 'comm@ttps.local',
    phone: null,
    fullName: 'Commercial Manager',
    roles: ['ADMIN'],
    permissions: ['finance.read', 'commercial.manage'],
    districtScopes: [],
    mfaEnabled: true,
    mfaVerified: true,
    preferredLocale: 'en',
  };

  const roleManagerAdmin: AuthenticatedUser = {
    userId: 'u-role',
    sessionId: 's-role',
    email: 'role@ttps.local',
    phone: null,
    fullName: 'Access Manager',
    roles: ['ADMIN'],
    permissions: ['role.manage'],
    districtScopes: [],
    mfaEnabled: true,
    mfaVerified: true,
    preferredLocale: 'en',
  };

  it('allows finance.read admins to view finance & settings data while blocking all mutations (403)', () => {
    expect(
      guard.canActivate(
        makeContext(FinanceController, FinanceController.prototype.getFinanceSummary, readOnlyAdmin)
      )
    ).toBe(true);
    expect(
      guard.canActivate(
        makeContext(FinanceController, FinanceController.prototype.listPayments, readOnlyAdmin)
      )
    ).toBe(true);
    expect(
      guard.canActivate(
        makeContext(FinanceController, FinanceController.prototype.getCommercialConfig, readOnlyAdmin)
      )
    ).toBe(true);
    expect(
      guard.canActivate(
        makeContext(
          AdminFeatureSettingsController,
          AdminFeatureSettingsController.prototype.getFeatureSettings,
          readOnlyAdmin
        )
      )
    ).toBe(true);

    expect(() =>
      guard.canActivate(
        makeContext(
          AdminFeatureSettingsController,
          AdminFeatureSettingsController.prototype.updateFeatureSettings,
          readOnlyAdmin
        )
      )
    ).toThrow(ForbiddenException);
    expect(() =>
      guard.canActivate(
        makeContext(
          FinanceController,
          FinanceController.prototype.updateCommercialConfig,
          readOnlyAdmin
        )
      )
    ).toThrow(ForbiddenException);
    expect(() =>
      guard.canActivate(
        makeContext(
          FinanceController,
          FinanceController.prototype.deletePartnerOverride,
          readOnlyAdmin
        )
      )
    ).toThrow(ForbiddenException);
    expect(() =>
      guard.canActivate(
        makeContext(FinanceController, FinanceController.prototype.processRefund, readOnlyAdmin)
      )
    ).toThrow(ForbiddenException);
    expect(() =>
      guard.canActivate(
        makeContext(FinanceController, FinanceController.prototype.createPayout, readOnlyAdmin)
      )
    ).toThrow(ForbiddenException);
    expect(() =>
      guard.canActivate(
        makeContext(FinanceController, FinanceController.prototype.listFinanceAdmins, readOnlyAdmin)
      )
    ).toThrow(ForbiddenException);
  });

  it('enforces separation between commercial.manage and role.manage', () => {
    expect(
      guard.canActivate(
        makeContext(
          FinanceController,
          FinanceController.prototype.updateCommercialConfig,
          commercialAdmin
        )
      )
    ).toBe(true);
    expect(
      guard.canActivate(
        makeContext(
          FinanceController,
          FinanceController.prototype.deletePartnerOverride,
          commercialAdmin
        )
      )
    ).toBe(true);
    expect(() =>
      guard.canActivate(
        makeContext(FinanceController, FinanceController.prototype.listFinanceAdmins, commercialAdmin)
      )
    ).toThrow(ForbiddenException);
    expect(() =>
      guard.canActivate(
        makeContext(
          FinanceController,
          FinanceController.prototype.delegateFinancePermission,
          commercialAdmin
        )
      )
    ).toThrow(ForbiddenException);

    expect(
      guard.canActivate(
        makeContext(
          FinanceController,
          FinanceController.prototype.listFinanceAdmins,
          roleManagerAdmin
        )
      )
    ).toBe(true);
    expect(
      guard.canActivate(
        makeContext(
          FinanceController,
          FinanceController.prototype.delegateFinancePermission,
          roleManagerAdmin
        )
      )
    ).toBe(true);
    expect(() =>
      guard.canActivate(
        makeContext(
          FinanceController,
          FinanceController.prototype.updateCommercialConfig,
          roleManagerAdmin
        )
      )
    ).toThrow(ForbiddenException);

    // Admin Partner Finance Inspection requires finance.read
    expect(
      guard.canActivate(
        makeContext(
          FinanceController,
          FinanceController.prototype.getPartnerFinanceDetails,
          readOnlyAdmin
        )
      )
    ).toBe(true);
    expect(() =>
      guard.canActivate(
        makeContext(
          FinanceController,
          FinanceController.prototype.getPartnerFinanceDetails,
          roleManagerAdmin
        )
      )
    ).toThrow(ForbiddenException);

    // Admin Platform Revenue dashboard & CSV export require ADMIN + finance.read
    expect(
      guard.canActivate(
        makeContext(
          FinanceController,
          FinanceController.prototype.getPlatformRevenue,
          readOnlyAdmin
        )
      )
    ).toBe(true);
    expect(
      guard.canActivate(
        makeContext(
          FinanceController,
          FinanceController.prototype.exportPlatformRevenueCsv,
          readOnlyAdmin
        )
      )
    ).toBe(true);
    expect(() =>
      guard.canActivate(
        makeContext(
          FinanceController,
          FinanceController.prototype.getPlatformRevenue,
          roleManagerAdmin
        )
      )
    ).toThrow(ForbiddenException);
    expect(() =>
      guard.canActivate(
        makeContext(
          FinanceController,
          FinanceController.prototype.exportPlatformRevenueCsv,
          roleManagerAdmin
        )
      )
    ).toThrow(ForbiddenException);

    // Host revenue & payout profile endpoints allow FARMER / PARTNER roles and deny STAFF / CUSTOMER / DDDP
    const farmerActor: AuthenticatedUser = {
      ...readOnlyAdmin,
      userId: 'u-farmer',
      roles: ['FARMER'],
      permissions: [],
    };
    const staffActor: AuthenticatedUser = {
      ...readOnlyAdmin,
      userId: 'u-staff',
      roles: ['STAFF'],
      permissions: ['finance.read'],
    };
    expect(
      guard.canActivate(
        makeContext(
          OwnerMarketplaceController,
          OwnerMarketplaceController.prototype.getOwnerRevenueDashboard,
          farmerActor
        )
      )
    ).toBe(true);
    expect(() =>
      guard.canActivate(
        makeContext(
          OwnerMarketplaceController,
          OwnerMarketplaceController.prototype.getOwnerRevenueDashboard,
          staffActor
        )
      )
    ).toThrow(ForbiddenException);
  });
});
