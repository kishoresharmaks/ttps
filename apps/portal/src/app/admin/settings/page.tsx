'use client';

import { Badge, Button, Input, LayerCard, Table } from '@cloudflare/kumo';
import {
  ArrowCounterClockwiseIcon,
  CurrencyInrIcon,
  SlidersHorizontalIcon,
} from '@phosphor-icons/react';
import {
  CursorPaginationMeta,
  SupportedLocale,
  calculateBookingAmounts,
  formatBpsToPercentInput,
  formatPaiseToRupeesInput,
  getTranslations,
  parsePercentToBps,
  parseRupeesToPaise,
} from '@ttps/shared';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
  stepCursorNext,
  stepCursorPrev,
} from '../../../components/CursorPaginationBar';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { AdminMfaSecurityCard } from '../../../components/AdminMfaSecurityCard';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';
import { getSettingsCapabilities } from '../../../lib/finance-permissions';

interface FeatureSettingsResponse {
  config: {
    smsOtpEnabled: boolean;
    payOnArrivalEnabled: boolean;
    payOnArrivalMaxActivePerCustomer: number;
    payOnArrivalNoShowGraceHours: number;
    loyaltyPointsPer100Inr: number;
  };
  channels: {
    sms: {
      provider: string;
      configured: boolean;
      adminEnabled: boolean;
      effectiveEnabled: boolean;
    };
    email: { provider: string; configured: boolean };
    razorpay: { configured: boolean };
  };
}

interface CommercialConfigResponse {
  config: {
    defaultCommissionBps: number;
    defaultPayoutTaxBps: number;
    defaultPlatformFeePaise: number;
    fullRefundNoticeHours: number;
    partialRefundNoticeHours: number;
    partialRefundBps: number;
  };
}

interface CommercialTargetItem {
  userId: string;
  displayName: string;
  email: string | null;
  roles: string[];
  partnerType: string | null;
  override: {
    commissionBps: number;
    platformFeePaise: number;
    notes: string | null;
    updatedAt: string;
  } | null;
}

interface CommercialOverrideItem {
  id: string;
  partnerUserId: string;
  displayName: string;
  email: string | null;
  roles: string[];
  commissionBps: number;
  platformFeePaise: number;
  notes: string | null;
  updatedAt: string;
}

interface PaginatedResult<T> {
  items: T[];
  pagination: CursorPaginationMeta;
}

interface AdminFinanceUser {
  id: string;
  email: string | null;
  fullName: string | null;
  financePermissions: string[];
}

const FINANCE_PERMISSION_LABELS: Record<
  'finance.read' | 'finance.refund' | 'finance.payout' | 'commercial.manage',
  string
> = {
  'finance.read': 'View Money & Settings',
  'finance.refund': 'Approve & Issue Refunds',
  'finance.payout': 'Create & Settle Payouts',
  'commercial.manage': 'Edit Fees & Channel Settings',
};

function formatInr(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

function AdminSettingsInner({
  locale,
  accessToken,
  actor,
  authLoading,
  onMfaChanged,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
  actor: OpsActorProfile | null;
  authLoading: boolean;
  onMfaChanged: () => void;
}) {
  const t = getTranslations(locale);
  const { canReadFinance, canManageCommercial, canManageRoles } = getSettingsCapabilities(
    actor?.permissions,
  );

  const [features, setFeatures] = useState<FeatureSettingsResponse | null>(null);
  const [featureReason, setFeatureReason] = useState('');
  const [loyaltyRate, setLoyaltyRate] = useState('0');

  const [commissionPct, setCommissionPct] = useState('0');
  const [payoutTaxPct, setPayoutTaxPct] = useState('0');
  const [platformFeeRupees, setPlatformFeeRupees] = useState('0');
  const [fullRefundHours, setFullRefundHours] = useState('24');
  const [partialRefundHours, setPartialRefundHours] = useState('6');
  const [partialRefundPct, setPartialRefundPct] = useState('50');
  const [commercialReason, setCommercialReason] = useState('');

  const [targetSearch, setTargetSearch] = useState('');
  const [targetNav, setTargetNav] = useState<CursorNavState>(() => resetCursorNav(10));
  const [targetsPageData, setTargetsPageData] = useState<PaginatedResult<CommercialTargetItem> | null>(
    null
  );
  const [overrideSearch, setOverrideSearch] = useState('');
  const [overrideNav, setOverrideNav] = useState<CursorNavState>(() => resetCursorNav(10));
  const [overridesPageData, setOverridesPageData] =
    useState<PaginatedResult<CommercialOverrideItem> | null>(null);

  const [overrideUserId, setOverrideUserId] = useState('');
  const [overrideCommissionPct, setOverrideCommissionPct] = useState('5');
  const [overrideFeeRupees, setOverrideFeeRupees] = useState('0');
  const [overrideNotes, setOverrideNotes] = useState('');
  const [overrideReason, setOverrideReason] = useState('');

  const [removingOverrideUserId, setRemovingOverrideUserId] = useState<string | null>(null);
  const [removeOverrideReason, setRemoveOverrideReason] = useState('');

  const [financeAdmins, setFinanceAdmins] = useState<AdminFinanceUser[]>([]);
  const [pendingPermToggle, setPendingPermToggle] = useState<{
    userId: string;
    userLabel: string;
    permissionKey: 'finance.read' | 'finance.refund' | 'finance.payout' | 'commercial.manage';
    enabled: boolean;
  } | null>(null);
  const [permReason, setPermReason] = useState('');

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    if (!canReadFinance && !canManageRoles) return;
    let active = true;

    Promise.resolve().then(() => {
      if (active) setLoading(true);
      const reqs: Promise<void>[] = [];
    if (canReadFinance) {
      reqs.push(
        portalApiRequest<FeatureSettingsResponse>('/admin/settings/features', { accessToken })
          .then((val) => {
            if (!active) return;
            setFeatures(val);
            setLoyaltyRate(String(val.config.loyaltyPointsPer100Inr));
          })
          .catch((err) => {
            if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load channels');
          })
      );
      reqs.push(
        portalApiRequest<CommercialConfigResponse>('/admin/finance/commercial-config', {
          accessToken,
        })
          .then((cfg) => {
            if (!active) return;
            setCommissionPct(formatBpsToPercentInput(cfg.config.defaultCommissionBps));
            setPayoutTaxPct(formatBpsToPercentInput(cfg.config.defaultPayoutTaxBps ?? 0));
            setPlatformFeeRupees(formatPaiseToRupeesInput(cfg.config.defaultPlatformFeePaise));
            setFullRefundHours(String(cfg.config.fullRefundNoticeHours));
            setPartialRefundHours(String(cfg.config.partialRefundNoticeHours));
            setPartialRefundPct(formatBpsToPercentInput(cfg.config.partialRefundBps));
          })
          .catch((err) => {
            if (active) {
              setErrorMsg((err as ApiErrorPayload).message || 'Unable to load commercial rules');
            }
          })
      );
      const tParams = buildCursorQueryParams(targetNav, { search: targetSearch });
      reqs.push(
        portalApiRequest<PaginatedResult<CommercialTargetItem>>(
          `/admin/finance/commercial-targets?${tParams.toString()}`,
          { accessToken }
        )
          .then((res) => {
            if (active) setTargetsPageData(res);
          })
          .catch(() => {})
      );

      const oParams = buildCursorQueryParams(overrideNav, { search: overrideSearch });
      reqs.push(
        portalApiRequest<PaginatedResult<CommercialOverrideItem>>(
          `/admin/finance/commercial-overrides?${oParams.toString()}`,
          { accessToken }
        )
          .then((res) => {
            if (active) setOverridesPageData(res);
          })
          .catch(() => {})
      );
    }

    if (canManageRoles) {
      reqs.push(
        portalApiRequest<AdminFinanceUser[]>('/admin/finance/admins', { accessToken })
          .then((rows) => {
            if (active) setFinanceAdmins(rows);
          })
          .catch((err) => {
            if (active) {
              setErrorMsg((err as ApiErrorPayload).message || 'Unable to load finance admins');
            }
          })
      );
    }

    return Promise.all(reqs).finally(() => {
      if (active) setLoading(false);
    });
    });

    return () => {
      active = false;
    };
  }, [
    accessToken,
    actor?.mfaVerified,
    canReadFinance,
    canManageRoles,
    targetNav,
    targetSearch,
    overrideNav,
    overrideSearch,
    reloadTick,
  ]);

  async function handleSaveFeatures(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !features || !canManageCommercial) return;
    if (featureReason.trim().length < 3) {
      setErrorMsg('Enter an audit reason (at least 3 characters) before saving channel settings.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updated = await portalApiRequest<FeatureSettingsResponse>('/admin/settings/features', {
        method: 'PATCH',
        accessToken,
        body: {
          smsOtpEnabled: features.config.smsOtpEnabled,
          payOnArrivalEnabled: features.config.payOnArrivalEnabled,
          payOnArrivalMaxActivePerCustomer: features.config.payOnArrivalMaxActivePerCustomer,
          loyaltyPointsPer100Inr: Number(loyaltyRate),
          reason: featureReason.trim(),
        },
      });
      setFeatures(updated);
      setFeatureReason('');
      setStatusMsg('Channel & booking controls saved and audited.');
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to save platform controls');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveCommercialConfig(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !canManageCommercial) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const parsedComm = parsePercentToBps(commissionPct, {
      minBps: 0,
      maxBps: 5000,
      label: 'TTPS Commission (%)',
    });
    if (!parsedComm.ok) {
      setErrorMsg(parsedComm.error);
      return;
    }
    const parsedTax = parsePercentToBps(payoutTaxPct, {
      minBps: 0,
      maxBps: 2000,
      label: 'Payout Tax / TDS (%)',
    });
    if (!parsedTax.ok) {
      setErrorMsg(parsedTax.error);
      return;
    }
    const parsedFee = parseRupeesToPaise(platformFeeRupees, {
      minPaise: 0,
      maxPaise: 500_000,
      label: 'Customer Service Fee (₹)',
    });
    if (!parsedFee.ok) {
      setErrorMsg(parsedFee.error);
      return;
    }
    const parsedPartial = parsePercentToBps(partialRefundPct, {
      minBps: 0,
      maxBps: 10_000,
      label: 'Partial Refund (%)',
    });
    if (!parsedPartial.ok) {
      setErrorMsg(parsedPartial.error);
      return;
    }

    const fullHrs = Number(fullRefundHours);
    const partialHrs = Number(partialRefundHours);
    if (!Number.isInteger(fullHrs) || fullHrs < 0 || fullHrs > 720) {
      setErrorMsg('Full refund notice hours must be an integer between 0 and 720.');
      return;
    }
    if (!Number.isInteger(partialHrs) || partialHrs < 0 || partialHrs > 720) {
      setErrorMsg('Partial refund notice hours must be an integer between 0 and 720.');
      return;
    }
    if (partialHrs > fullHrs) {
      setErrorMsg('Partial refund notice hours cannot exceed full refund notice hours.');
      return;
    }
    if (commercialReason.trim().length < 3) {
      setErrorMsg('Enter an audit reason (at least 3 characters) before saving fee rules.');
      return;
    }

    setBusy(true);
    try {
      await portalApiRequest('/admin/finance/commercial-config', {
        method: 'PUT',
        accessToken,
        body: {
          defaultCommissionBps: parsedComm.value,
          defaultPayoutTaxBps: parsedTax.value,
          defaultPlatformFeePaise: parsedFee.value,
          fullRefundNoticeHours: fullHrs,
          partialRefundNoticeHours: partialHrs,
          partialRefundBps: parsedPartial.value,
          reason: commercialReason.trim(),
        },
      });
      setCommercialReason('');
      setStatusMsg('Default commercial & cancellation rules updated and audited.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to save commercial config');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveOverride(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !canManageCommercial) return;
    setErrorMsg(null);
    setStatusMsg(null);

    if (!overrideUserId.trim()) {
      setErrorMsg('Select a farmer or partner account from the list first.');
      return;
    }
    const parsedComm = parsePercentToBps(overrideCommissionPct, {
      minBps: 0,
      maxBps: 5000,
      label: 'Custom Commission (%)',
    });
    if (!parsedComm.ok) {
      setErrorMsg(parsedComm.error);
      return;
    }
    const parsedFee = parseRupeesToPaise(overrideFeeRupees, {
      minPaise: 0,
      maxPaise: 500_000,
      label: 'Custom Customer Fee (₹)',
    });
    if (!parsedFee.ok) {
      setErrorMsg(parsedFee.error);
      return;
    }
    if (overrideReason.trim().length < 3) {
      setErrorMsg('Enter an audit reason (at least 3 characters) for this custom partner rate.');
      return;
    }

    setBusy(true);
    try {
      await portalApiRequest(
        `/admin/finance/partners/${overrideUserId.trim()}/commercial-override`,
        {
          method: 'PUT',
          accessToken,
          body: {
            commissionBps: parsedComm.value,
            platformFeePaise: parsedFee.value,
            notes: overrideNotes.trim() || undefined,
            reason: overrideReason.trim(),
          },
        }
      );
      setOverrideUserId('');
      setOverrideNotes('');
      setOverrideReason('');
      setStatusMsg('Partner custom commercial rate saved and audited.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to save partner override');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveOverride(partnerUserId: string) {
    if (!accessToken || !canManageCommercial) return;
    if (removeOverrideReason.trim().length < 3) {
      setErrorMsg('Enter an audit reason (at least 3 characters) to reset a partner rate.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/finance/partners/${partnerUserId}/commercial-override`, {
        method: 'DELETE',
        accessToken,
        body: { reason: removeOverrideReason.trim() },
      });
      setRemovingOverrideUserId(null);
      setRemoveOverrideReason('');
      setStatusMsg('Partner reset to platform default commercial rate.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to reset partner rate');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmPermissionToggle() {
    if (!accessToken || !pendingPermToggle || !canManageRoles) return;
    if (permReason.trim().length < 3) {
      setErrorMsg('Enter an audit reason (at least 3 characters) before changing access.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/finance/admins/${pendingPermToggle.userId}/permissions`, {
        method: 'POST',
        accessToken,
        body: {
          permissionKey: pendingPermToggle.permissionKey,
          enabled: pendingPermToggle.enabled,
          reason: permReason.trim(),
        },
      });
      setStatusMsg(
        `${pendingPermToggle.enabled ? 'Granted' : 'Revoked'} "${FINANCE_PERMISSION_LABELS[pendingPermToggle.permissionKey]}" for ${pendingPermToggle.userLabel}.`
      );
      setPendingPermToggle(null);
      setPermReason('');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update Finance permission');
    } finally {
      setBusy(false);
    }
  }

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor || !actor.mfaVerified) {
    return (
      <ConsoleLinkButton href="/admin/login" variant="primary">
        {t.opsPortal.signInCta}
      </ConsoleLinkButton>
    );
  }

  if (!canReadFinance && !canManageRoles) {
    return (
      <ConsoleAlert
        variant="error"
        title="Access Restricted"
        description="You need finance.read, commercial.manage, or role.manage permission to access Settings & Rules."
      />
    );
  }

  const previewComm = parsePercentToBps(commissionPct, { maxBps: 5000 });
  const previewTax = parsePercentToBps(payoutTaxPct, { maxBps: 2000 });
  const previewFee = parseRupeesToPaise(platformFeeRupees, { maxPaise: 500_000 });
  const samplePreview =
    previewComm.ok && previewTax.ok && previewFee.ok
      ? calculateBookingAmounts({
          unitPricePaise: 100_000,
          guestCount: 1,
          commissionBps: previewComm.value,
          platformFeePaise: previewFee.value,
          taxBps: previewTax.value,
        })
      : null;

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.adminEyebrow}
        title="Settings & Commercial Rules"
        subtitle="Manage SMS & arrival booking controls, commission & refund policies, custom partner rates, and team finance permissions."
        icon={<SlidersHorizontalIcon size={20} weight="duotone" />}
        actions={
          canReadFinance ? (
            <ConsoleLinkButton href="/admin/finance" variant="secondary">
              <CurrencyInrIcon size={15} />
              <span>Finance Operations</span>
            </ConsoleLinkButton>
          ) : undefined
        }
      />

      {canReadFinance && !canManageCommercial && (
        <ConsoleAlert
          variant="info"
          title="View-Only Settings Access"
          description="You hold finance.read permission. Channel toggles, default rates, and partner overrides require commercial.manage to edit."
        />
      )}

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}
      {loading && <ConsoleLoading label={t.common.loading} />}

      {/* 1. Channels & Booking Controls */}
      {canReadFinance && features && (
        <ConsoleSection
          title="1. Channels & Booking Controls"
          description="Readiness reflects whether server credentials are present; it does not send test traffic. All runtime changes require an audit reason."
        >
          <div className="mb-4 grid gap-3 sm:grid-cols-3 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-kumo-fill bg-kumo-elevated px-3 py-2.5">
              <div>
                <div className="font-semibold text-kumo-strong">Email Delivery</div>
                <div className="text-[11px] text-kumo-subtle">
                  Provider: {features.channels.email.provider}
                </div>
              </div>
              <Badge variant={features.channels.email.configured ? 'green' : 'warning'}>
                {features.channels.email.configured ? 'Configured' : 'Not configured'}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-kumo-fill bg-kumo-elevated px-3 py-2.5">
              <div>
                <div className="font-semibold text-kumo-strong">SMS OTP Gateway</div>
                <div className="text-[11px] text-kumo-subtle">
                  Provider: {features.channels.sms.provider}
                </div>
              </div>
              <Badge variant={features.channels.sms.configured ? 'green' : 'warning'}>
                {features.channels.sms.configured ? 'Configured' : 'Not configured'}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-kumo-fill bg-kumo-elevated px-3 py-2.5">
              <div>
                <div className="font-semibold text-kumo-strong">Razorpay Checkout</div>
                <div className="text-[11px] text-kumo-subtle">Online payments</div>
              </div>
              <Badge variant={features.channels.razorpay.configured ? 'green' : 'warning'}>
                {features.channels.razorpay.configured ? 'Configured' : 'Not configured'}
              </Badge>
            </div>
          </div>

          <form onSubmit={handleSaveFeatures} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end">
              <label className="flex items-center gap-2 rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-xs font-medium text-kumo-strong">
                <input
                  type="checkbox"
                  disabled={!canManageCommercial}
                  checked={features.config.smsOtpEnabled}
                  onChange={(e) =>
                    setFeatures({
                      ...features,
                      config: { ...features.config, smsOtpEnabled: e.target.checked },
                    })
                  }
                />
                <span>Allow SMS OTP Verification</span>
              </label>

              <label className="flex items-center gap-2 rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-xs font-medium text-kumo-strong">
                <input
                  type="checkbox"
                  disabled={!canManageCommercial}
                  checked={features.config.payOnArrivalEnabled}
                  onChange={(e) =>
                    setFeatures({
                      ...features,
                      config: { ...features.config, payOnArrivalEnabled: e.target.checked },
                    })
                  }
                />
                <span>Allow Pay on Arrival at Farm</span>
              </label>

              <Input
                label="Max Unpaid Arrival Bookings / Customer"
                type="number"
                min={1}
                max={10}
                disabled={!canManageCommercial}
                value={String(features.config.payOnArrivalMaxActivePerCustomer)}
                onChange={(e) =>
                  setFeatures({
                    ...features,
                    config: {
                      ...features.config,
                      payOnArrivalMaxActivePerCustomer: Number(e.target.value),
                    },
                  })
                }
              />

              <Input
                label="Loyalty Points per ₹100 Spent"
                type="number"
                min={0}
                max={100000}
                disabled={!canManageCommercial}
                value={loyaltyRate}
                onChange={(e) => setLoyaltyRate(e.target.value)}
              />
            </div>

            {canManageCommercial && (
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[240px]">
                  <Input
                    label="Audit Reason (required, min 3 characters)"
                    type="text"
                    required
                    placeholder="Why are you changing channel or booking settings?"
                    value={featureReason}
                    onChange={(e) => setFeatureReason(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="primary" loading={busy} disabled={busy}>
                  Save Channel Controls
                </Button>
              </div>
            )}
          </form>
        </ConsoleSection>
      )}

      {/* 2. Default Commission, Fee & Cancellation Policy */}
      {canReadFinance && (
        <ConsoleSection
          title="2. Default Fees, Commission & Cancellation Policy"
          description="Enter plain percentages (up to 50.00%, max 2 decimals) and Rupees (₹). Past bookings always keep the rates snapshotted when booked."
        >
          <form onSubmit={handleSaveCommercialConfig} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <Input
                label="TTPS Commission (%)"
                type="text"
                inputMode="decimal"
                disabled={!canManageCommercial}
                placeholder="e.g. 5 or 5.25"
                value={commissionPct}
                onChange={(e) => setCommissionPct(e.target.value)}
              />
              <Input
                label="Payout Tax / TDS (%)"
                type="text"
                inputMode="decimal"
                disabled={!canManageCommercial}
                placeholder="e.g. 0 or 1 or 5"
                value={payoutTaxPct}
                onChange={(e) => setPayoutTaxPct(e.target.value)}
              />
              <Input
                label="Customer Service Fee (₹)"
                type="text"
                inputMode="decimal"
                disabled={!canManageCommercial}
                placeholder="e.g. 20 or 25.50"
                value={platformFeeRupees}
                onChange={(e) => setPlatformFeeRupees(e.target.value)}
              />
              <Input
                label="Full Refund Window (Hours)"
                type="number"
                min={0}
                max={720}
                disabled={!canManageCommercial}
                value={fullRefundHours}
                onChange={(e) => setFullRefundHours(e.target.value)}
              />
              <Input
                label="Partial Refund Window (Hours)"
                type="number"
                min={0}
                max={720}
                disabled={!canManageCommercial}
                value={partialRefundHours}
                onChange={(e) => setPartialRefundHours(e.target.value)}
              />
              <Input
                label="Partial Refund Amount (%)"
                type="text"
                inputMode="decimal"
                disabled={!canManageCommercial}
                placeholder="e.g. 50"
                value={partialRefundPct}
                onChange={(e) => setPartialRefundPct(e.target.value)}
              />
            </div>

            {samplePreview && (
              <div className="rounded-lg border border-kumo-fill bg-kumo-elevated px-3.5 py-2.5 text-xs text-kumo-default tabular-nums">
                <span className="font-semibold text-kumo-strong">Example on a ₹1,000.00 booking:</span>{' '}
                Customer pays <strong>{formatInr(samplePreview.totalPayablePaise)}</strong> · TTPS
                commission is <strong>{formatInr(samplePreview.platformCommissionPaise)}</strong> ·
                Tax/TDS is <strong>{formatInr(samplePreview.taxPaise)}</strong> ·
                Customer fee is <strong>{formatInr(samplePreview.totalPayablePaise - samplePreview.subtotalPaise)}</strong> ·
                Host net is <strong>{formatInr(samplePreview.farmerNetPaise)}</strong>
              </div>
            )}

            {canManageCommercial && (
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[240px]">
                  <Input
                    label="Audit Reason (required, min 3 characters)"
                    type="text"
                    required
                    placeholder="Reason for updating default commission or refund windows..."
                    value={commercialReason}
                    onChange={(e) => setCommercialReason(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="primary" loading={busy} disabled={busy}>
                  Save Fee &amp; Refund Rules
                </Button>
              </div>
            )}
          </form>
        </ConsoleSection>
      )}

      {/* 3. Custom Partner Rates */}
      {canReadFinance && (
        <ConsoleSection
          title="3. Custom Partner Rates"
          description="Set bespoke commission or customer service fee rates for eligible Farmers, Franchise Partners, or Independent Brands."
        >
          <div className="space-y-4">
            {canManageCommercial && (
              <form
                onSubmit={handleSaveOverride}
                className="space-y-3 rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5"
              >
                <div className="grid gap-3 md:grid-cols-4 items-end">
                  <div className="md:col-span-2 space-y-2">
                    <div className="flex items-end gap-2">
                      <div className="flex-1">
                        <Input
                          label="Find Eligible Farmer / Partner"
                          type="text"
                          placeholder="Search name, brand, or email..."
                          value={targetSearch}
                          onChange={(e) => {
                            setTargetSearch(e.target.value);
                            setTargetNav((prev) => resetCursorNav(prev.limit));
                          }}
                        />
                      </div>
                      {targetsPageData && (targetsPageData.pagination.hasPrev || targetsPageData.pagination.hasNext) && (
                        <div className="flex items-center gap-1 pb-1">
                          <Button
                            size="xs"
                            variant="secondary"
                            disabled={!targetsPageData.pagination.hasPrev}
                            onClick={() =>
                              setTargetNav((prev) => stepCursorPrev(prev, targetsPageData.pagination))
                            }
                          >
                            Prev
                          </Button>
                          <Button
                            size="xs"
                            variant="secondary"
                            disabled={!targetsPageData.pagination.hasNext}
                            onClick={() =>
                              setTargetNav((prev) => stepCursorNext(prev, targetsPageData.pagination))
                            }
                          >
                            Next
                          </Button>
                        </div>
                      )}
                    </div>

                    <select
                      aria-label="Select partner or farmer"
                      value={overrideUserId}
                      onChange={(e) => {
                        const chosenId = e.target.value;
                        setOverrideUserId(chosenId);
                        const match = targetsPageData?.items.find((tItem) => tItem.userId === chosenId);
                        if (match?.override) {
                          setOverrideCommissionPct(
                            formatBpsToPercentInput(match.override.commissionBps)
                          );
                          setOverrideFeeRupees(
                            formatPaiseToRupeesInput(match.override.platformFeePaise)
                          );
                          setOverrideNotes(match.override.notes ?? '');
                        }
                      }}
                      className="h-9 w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 text-sm text-kumo-default"
                    >
                      <option value="">
                        Select farmer or partner ({targetsPageData?.pagination.total ?? 0} eligible)...
                      </option>
                      {targetsPageData?.items.map((target) => (
                        <option key={target.userId} value={target.userId}>
                          {target.displayName} ({target.roles.join(', ')})
                          {target.override
                            ? ` [Custom: ${formatBpsToPercentInput(target.override.commissionBps)}%]`
                            : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <Input
                    label="Commission (%)"
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="e.g. 5.25"
                    value={overrideCommissionPct}
                    onChange={(e) => setOverrideCommissionPct(e.target.value)}
                  />
                  <Input
                    label="Service Fee (₹)"
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="e.g. 0 or 15"
                    value={overrideFeeRupees}
                    onChange={(e) => setOverrideFeeRupees(e.target.value)}
                  />
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <Input
                    label="Internal Agreement Notes (optional)"
                    type="text"
                    placeholder="Contract term or memo..."
                    value={overrideNotes}
                    onChange={(e) => setOverrideNotes(e.target.value)}
                  />
                  <Input
                    label="Audit Reason (required, min 3 characters)"
                    type="text"
                    required
                    placeholder="Why is this partner getting a custom rate?"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                  />
                </div>

                <Button type="submit" variant="primary" loading={busy} disabled={busy}>
                  Save Partner Rate
                </Button>
              </form>
            )}

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-kumo-strong">
                  Active Custom Partner Rates ({overridesPageData?.pagination.total ?? 0})
                </div>
                <Input
                  size="sm"
                  type="text"
                  placeholder="Filter custom rates..."
                  value={overrideSearch}
                  onChange={(e) => {
                    setOverrideSearch(e.target.value);
                    setOverrideNav((prev) => resetCursorNav(prev.limit));
                  }}
                />
              </div>

              {!overridesPageData || overridesPageData.items.length === 0 ? (
                <p className="text-xs text-kumo-subtle">
                  No custom partner rates set. All partners use the default rules above.
                </p>
              ) : (
                <LayerCard className="overflow-hidden p-0">
                  <Table>
                    <Table.Header>
                      <Table.Row>
                        <Table.Head>Partner / Farmer</Table.Head>
                        <Table.Head>Commission</Table.Head>
                        <Table.Head>Customer Fee</Table.Head>
                        <Table.Head>Notes</Table.Head>
                        {canManageCommercial && <Table.Head>Actions</Table.Head>}
                      </Table.Row>
                    </Table.Header>
                    <Table.Body>
                      {overridesPageData.items.map((ov) => {
                        const isRemoving = removingOverrideUserId === ov.partnerUserId;
                        return (
                          <Table.Row key={ov.id}>
                            <Table.Cell>
                              <div className="font-semibold text-kumo-strong">{ov.displayName}</div>
                              <div className="text-[11px] text-kumo-subtle">
                                {ov.email || ov.roles.join(', ')}
                              </div>
                            </Table.Cell>
                            <Table.Cell className="text-xs font-semibold tabular-nums">
                              {formatBpsToPercentInput(ov.commissionBps)}%
                            </Table.Cell>
                            <Table.Cell className="text-xs tabular-nums">
                              {formatInr(ov.platformFeePaise)}
                            </Table.Cell>
                            <Table.Cell className="text-xs text-kumo-subtle">
                              {ov.notes || '—'}
                            </Table.Cell>
                            {canManageCommercial && (
                              <Table.Cell>
                                {isRemoving ? (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={removeOverrideReason}
                                      onChange={(e) => setRemoveOverrideReason(e.target.value)}
                                      placeholder="Audit reason (min 3 chars)"
                                      className="h-7 w-44 rounded border border-kumo-fill bg-kumo-base px-2 text-xs text-kumo-default"
                                    />
                                    <Button
                                      size="xs"
                                      variant="destructive"
                                      disabled={busy}
                                      onClick={() => handleRemoveOverride(ov.partnerUserId)}
                                    >
                                      Confirm Reset
                                    </Button>
                                    <Button
                                      size="xs"
                                      variant="secondary"
                                      onClick={() => {
                                        setRemovingOverrideUserId(null);
                                        setRemoveOverrideReason('');
                                      }}
                                    >
                                      Cancel
                                    </Button>
                                  </div>
                                ) : (
                                  <div className="flex flex-wrap gap-1.5">
                                    <Button
                                      size="xs"
                                      variant="secondary"
                                      onClick={() => {
                                        setOverrideUserId(ov.partnerUserId);
                                        setOverrideCommissionPct(
                                          formatBpsToPercentInput(ov.commissionBps)
                                        );
                                        setOverrideFeeRupees(
                                          formatPaiseToRupeesInput(ov.platformFeePaise)
                                        );
                                        setOverrideNotes(ov.notes ?? '');
                                      }}
                                    >
                                      Edit
                                    </Button>
                                    <Button
                                      size="xs"
                                      variant="secondary-destructive"
                                      icon={<ArrowCounterClockwiseIcon size={12} />}
                                      onClick={() => {
                                        setRemovingOverrideUserId(ov.partnerUserId);
                                        setRemoveOverrideReason('');
                                      }}
                                    >
                                      Reset to Default
                                    </Button>
                                  </div>
                                )}
                              </Table.Cell>
                            )}
                          </Table.Row>
                        );
                      })}
                    </Table.Body>
                  </Table>
                </LayerCard>
              )}

              {overridesPageData && (
                <CursorPaginationBar
                  itemCount={overridesPageData.items.length}
                  pagination={overridesPageData.pagination}
                  nav={overrideNav}
                  loading={loading}
                  pageSizeOptions={[10, 20, 50]}
                  itemLabel="overrides"
                  onChange={setOverrideNav}
                />
              )}
            </div>
          </div>
        </ConsoleSection>
      )}

      {/* 4. Team Finance Permissions */}
      {canManageRoles && (
        <ConsoleSection
          title="4. Team Finance Access"
          description="Grant or revoke money and settings access for Admin team members with audited reasons."
        >
          {pendingPermToggle && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs">
              <span className="font-semibold text-amber-900">
                {pendingPermToggle.enabled ? 'Grant' : 'Revoke'}{' '}
                &ldquo;{FINANCE_PERMISSION_LABELS[pendingPermToggle.permissionKey]}&rdquo; for{' '}
                {pendingPermToggle.userLabel}:
              </span>
              <input
                type="text"
                value={permReason}
                onChange={(e) => setPermReason(e.target.value)}
                placeholder="Required audit reason (min 3 chars)"
                className="h-8 flex-1 min-w-[220px] rounded border border-amber-300 bg-white px-2.5 text-xs text-kumo-default"
              />
              <Button
                size="xs"
                variant={pendingPermToggle.enabled ? 'primary' : 'destructive'}
                disabled={busy}
                onClick={handleConfirmPermissionToggle}
              >
                Confirm
              </Button>
              <Button
                size="xs"
                variant="secondary"
                onClick={() => {
                  setPendingPermToggle(null);
                  setPermReason('');
                }}
              >
                Cancel
              </Button>
            </div>
          )}

          {financeAdmins.length === 0 ? (
            <p className="text-xs text-kumo-subtle">No Admin accounts found.</p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {financeAdmins.map((adm) => {
                const userLabel = adm.fullName || adm.email || adm.id;
                return (
                  <div
                    key={adm.id}
                    className="space-y-2 rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5"
                  >
                    <div className="font-semibold text-kumo-strong">
                      {userLabel} {adm.email ? `(${adm.email})` : ''}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          'finance.read',
                          'finance.refund',
                          'finance.payout',
                          'commercial.manage',
                        ] as const
                      ).map((perm) => {
                        const granted = adm.financePermissions.includes(perm);
                        return (
                          <Button
                            key={perm}
                            size="xs"
                            variant={granted ? 'primary' : 'secondary'}
                            disabled={busy}
                            onClick={() => {
                              setPendingPermToggle({
                                userId: adm.id,
                                userLabel,
                                permissionKey: perm,
                                enabled: !granted,
                              });
                              setPermReason('');
                            }}
                          >
                            {granted
                              ? `✓ ${FINANCE_PERMISSION_LABELS[perm]}`
                              : `+ Grant: ${FINANCE_PERMISSION_LABELS[perm]}`}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ConsoleSection>
      )}

      <AdminMfaSecurityCard
        accessToken={accessToken}
        actor={actor}
        onMfaChanged={onMfaChanged}
      />
    </div>
  );
}

export default function AdminSettingsPage() {
  return (
    <OpsShell mode="admin">
      {({ locale, accessToken, actor, authLoading, refreshAuth }) => (
        <AdminSettingsInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
          onMfaChanged={refreshAuth}
        />
      )}
    </OpsShell>
  );
}
