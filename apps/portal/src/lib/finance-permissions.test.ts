import { describe, expect, it } from 'vitest';
import {
  getFinanceNavVisibility,
  getFinanceOperationsCapabilities,
  getSettingsCapabilities,
} from './finance-permissions';

describe('admin finance & settings permission gating', () => {
  it('allows full Admin access to operations, settings sections, and mutations', () => {
    const fullPerms = [
      'finance.read',
      'finance.refund',
      'finance.payout',
      'commercial.manage',
      'role.manage',
    ];
    expect(getFinanceNavVisibility(fullPerms)).toEqual({
      showPlatformRevenue: true,
      showFinanceOperations: true,
      showSettingsAndRules: true,
    });
    expect(getFinanceOperationsCapabilities(fullPerms)).toEqual({
      canRead: true,
      canRefund: true,
      canPayout: true,
      canViewSettings: true,
    });
    expect(getSettingsCapabilities(fullPerms)).toEqual({
      canReadFinance: true,
      canManageCommercial: true,
      canManageRoles: true,
      showChannelsSection: true,
      showDefaultPolicySection: true,
      showPartnerRatesSection: true,
      showTeamAccessSection: true,
      canEditChannels: true,
      canEditDefaultPolicy: true,
      canEditPartnerRates: true,
      canEditTeamAccess: true,
      hasAnySettingsAccess: true,
    });
  });

  it('keeps finance.read-only admins strictly read-only without edit or team access controls', () => {
    const readOnly = ['finance.read'];
    expect(getFinanceNavVisibility(readOnly)).toEqual({
      showPlatformRevenue: true,
      showFinanceOperations: true,
      showSettingsAndRules: true,
    });
    expect(getFinanceOperationsCapabilities(readOnly)).toEqual({
      canRead: true,
      canRefund: false,
      canPayout: false,
      canViewSettings: true,
    });
    expect(getSettingsCapabilities(readOnly)).toEqual({
      canReadFinance: true,
      canManageCommercial: false,
      canManageRoles: false,
      showChannelsSection: true,
      showDefaultPolicySection: true,
      showPartnerRatesSection: true,
      showTeamAccessSection: false,
      canEditChannels: false,
      canEditDefaultPolicy: false,
      canEditPartnerRates: false,
      canEditTeamAccess: false,
      hasAnySettingsAccess: true,
    });
  });

  it('limits commercial.manage + finance.read admins to commercial settings without role management', () => {
    const commercialOnly = ['finance.read', 'commercial.manage'];
    const caps = getSettingsCapabilities(commercialOnly);
    expect(caps.canEditChannels).toBe(true);
    expect(caps.canEditDefaultPolicy).toBe(true);
    expect(caps.canEditPartnerRates).toBe(true);
    expect(caps.showTeamAccessSection).toBe(false);
    expect(caps.canEditTeamAccess).toBe(false);
  });

  it('shows only Team Finance Access to a role.manage-only admin and hides Finance Operations', () => {
    const roleOnly = ['role.manage'];
    expect(getFinanceNavVisibility(roleOnly)).toEqual({
      showPlatformRevenue: false,
      showFinanceOperations: false,
      showSettingsAndRules: true,
    });
    expect(getSettingsCapabilities(roleOnly)).toEqual({
      canReadFinance: false,
      canManageCommercial: false,
      canManageRoles: true,
      showChannelsSection: false,
      showDefaultPolicySection: false,
      showPartnerRatesSection: false,
      showTeamAccessSection: true,
      canEditChannels: false,
      canEditDefaultPolicy: false,
      canEditPartnerRates: false,
      canEditTeamAccess: true,
      hasAnySettingsAccess: true,
    });
  });

  it('hides both Finance Operations and Settings & Rules when actor has no finance or role permissions', () => {
    const none = ['farm.read', 'district.manage'];
    expect(getFinanceNavVisibility(none)).toEqual({
      showPlatformRevenue: false,
      showFinanceOperations: false,
      showSettingsAndRules: false,
    });
    expect(getFinanceOperationsCapabilities(none)).toEqual({
      canRead: false,
      canRefund: false,
      canPayout: false,
      canViewSettings: false,
    });
    expect(getSettingsCapabilities(none).hasAnySettingsAccess).toBe(false);
  });
});
