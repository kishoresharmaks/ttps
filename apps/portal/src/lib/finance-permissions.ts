export interface FinanceNavVisibility {
  showPlatformRevenue: boolean;
  showFinanceOperations: boolean;
  showSettingsAndRules: boolean;
}

export interface FinanceOperationsCapabilities {
  canRead: boolean;
  canRefund: boolean;
  canPayout: boolean;
  canViewSettings: boolean;
}

export interface SettingsCapabilities {
  canReadFinance: boolean;
  canManageCommercial: boolean;
  canManageRoles: boolean;
  showChannelsSection: boolean;
  showDefaultPolicySection: boolean;
  showPartnerRatesSection: boolean;
  showTeamAccessSection: boolean;
  canEditChannels: boolean;
  canEditDefaultPolicy: boolean;
  canEditPartnerRates: boolean;
  canEditTeamAccess: boolean;
  hasAnySettingsAccess: boolean;
}

const hasAnyPermission = (
  permissions: readonly string[],
  candidates: readonly string[],
): boolean => candidates.some((key) => permissions.includes(key));

export function getFinanceNavVisibility(
  permissions?: readonly string[] | null,
): FinanceNavVisibility {
  if (!permissions) {
    return {
      showPlatformRevenue: true,
      showFinanceOperations: true,
      showSettingsAndRules: true,
    };
  }
  return {
    showPlatformRevenue: permissions.includes('finance.read'),
    showFinanceOperations: hasAnyPermission(permissions, [
      'finance.read',
      'finance.refund',
      'finance.payout',
    ]),
    showSettingsAndRules: hasAnyPermission(permissions, [
      'finance.read',
      'commercial.manage',
      'role.manage',
    ]),
  };
}

export function getFinanceOperationsCapabilities(
  permissions?: readonly string[] | null,
): FinanceOperationsCapabilities {
  const perms = permissions ?? [];
  const canRead = perms.includes('finance.read');
  return {
    canRead,
    canRefund: perms.includes('finance.refund'),
    canPayout: perms.includes('finance.payout'),
    canViewSettings:
      canRead ||
      perms.includes('commercial.manage') ||
      perms.includes('role.manage'),
  };
}

export function getSettingsCapabilities(
  permissions?: readonly string[] | null,
): SettingsCapabilities {
  const perms = permissions ?? [];
  const canReadFinance = perms.includes('finance.read');
  const canManageCommercial = perms.includes('commercial.manage');
  const canManageRoles = perms.includes('role.manage');

  return {
    canReadFinance,
    canManageCommercial,
    canManageRoles,
    showChannelsSection: canReadFinance,
    showDefaultPolicySection: canReadFinance,
    showPartnerRatesSection: canReadFinance,
    showTeamAccessSection: canManageRoles,
    canEditChannels: canManageCommercial,
    canEditDefaultPolicy: canManageCommercial,
    canEditPartnerRates: canManageCommercial,
    canEditTeamAccess: canManageRoles,
    hasAnySettingsAccess: canReadFinance || canManageRoles,
  };
}
