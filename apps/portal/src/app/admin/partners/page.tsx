'use client';

import { Badge, Button, ClipboardText, Input, LayerCard, Table } from '@cloudflare/kumo';
import {
  ArrowSquareOutIcon,
  CaretDownIcon,
  CaretUpIcon,
  CheckCircleIcon,
  HandshakeIcon,
  PlusIcon,
  ShieldWarningIcon,
  UserPlusIcon,
} from '@phosphor-icons/react';
import {
  CursorPaginationMeta,
  FRANCHISE_AGREEMENT_STATUSES,
  FRANCHISE_INSPECTION_OUTCOMES,
  FRANCHISE_TRAINING_STATUSES,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import Link from 'next/link';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
} from '../../../components/CursorPaginationBar';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
  FarmStatusBadge,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface PartnerDirectoryItem {
  userId: string;
  email: string | null;
  phone: string | null;
  fullName: string | null;
  accountStatus: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
  createdAt: string;
  roles: string[];
  partnerType: 'FRANCHISE' | 'INDEPENDENT';
  profile: {
    id: string;
    partnerType: 'FRANCHISE' | 'INDEPENDENT';
    businessBrandName: string;
    contactEmail: string | null;
    contactPhone: string | null;
    websiteUrl: string | null;
    description: string | null;
    updatedAt: string;
  } | null;
  franchiseCompliance: {
    id: string;
    territoryNotes: string | null;
    agreementCode: string | null;
    agreementStatus: (typeof FRANCHISE_AGREEMENT_STATUSES)[number];
    trainingStatus: (typeof FRANCHISE_TRAINING_STATUSES)[number];
    inspectionOutcome: (typeof FRANCHISE_INSPECTION_OUTCOMES)[number];
    correctiveActionNotes: string | null;
    feeRecordNotes: string | null;
    updatedAt: string;
  } | null;
  farmsCount: number;
  publishedFarmsCount: number;
  farms: Array<{
    id: string;
    name: string;
    slug: string;
    status:
      | 'DRAFT'
      | 'SUBMITTED'
      | 'UNDER_REVIEW'
      | 'CORRECTION_REQUESTED'
      | 'APPROVED'
      | 'PUBLISHED'
      | 'PAUSED'
      | 'SUSPENDED'
      | 'REJECTED';
    district: { id: string; nameEn: string; nameTa: string; state: string };
  }>;
}

const AGREEMENT_LABELS: Record<(typeof FRANCHISE_AGREEMENT_STATUSES)[number], string> = {
  PENDING: 'Agreement Pending',
  SIGNED: 'Agreement Signed',
  EXPIRED: 'Agreement Expired',
  REVOKED: 'Agreement Revoked',
};

const TRAINING_LABELS: Record<(typeof FRANCHISE_TRAINING_STATUSES)[number], string> = {
  NOT_STARTED: 'Training Not Started',
  IN_PROGRESS: 'Training In Progress',
  COMPLETED: 'Training Completed',
};

const INSPECTION_LABELS: Record<(typeof FRANCHISE_INSPECTION_OUTCOMES)[number], string> = {
  NOT_INSPECTED: 'Not Inspected',
  PASSED: 'Inspection Passed',
  ACTION_REQUIRED: 'Action Required',
  FAILED: 'Inspection Failed',
};

function getComplianceBadge(partner: PartnerDirectoryItem): {
  label: string;
  variant: 'green' | 'warning' | 'red' | 'neutral';
} {
  if (partner.partnerType === 'INDEPENDENT') {
    return { label: 'Independent Brand', variant: 'neutral' };
  }
  const fc = partner.franchiseCompliance;
  if (!fc) {
    return { label: 'Needs Setup', variant: 'warning' };
  }
  if (fc.agreementStatus === 'REVOKED' || fc.inspectionOutcome === 'FAILED') {
    return { label: 'Compliance Issue', variant: 'red' };
  }
  if (
    fc.agreementStatus === 'SIGNED' &&
    fc.trainingStatus === 'COMPLETED' &&
    fc.inspectionOutcome === 'PASSED'
  ) {
    return { label: 'Compliant', variant: 'green' };
  }
  return { label: 'In Progress', variant: 'warning' };
}

function AdminPartnersInner({
  locale,
  accessToken,
  actor,
  authLoading,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
  actor: OpsActorProfile | null;
  authLoading: boolean;
}) {
  const t = getTranslations(locale);
  const [partners, setPartners] = useState<PartnerDirectoryItem[]>([]);
  const [partnersPagination, setPartnersPagination] = useState<CursorPaginationMeta | null>(null);
  const [nav, setNav] = useState<CursorNavState>(() => resetCursorNav(25));
  const [partnerTypeFilter, setPartnerTypeFilter] = useState<'' | 'FRANCHISE' | 'INDEPENDENT'>('');
  const [search, setSearch] = useState('');
  const [expandedPartnerId, setExpandedPartnerId] = useState<string | null>(null);

  // Invite partner drawer
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'FRANCHISE_PARTNER' | 'INDEPENDENT_PARTNER'>(
    'INDEPENDENT_PARTNER'
  );
  const [inviteTokenOut, setInviteTokenOut] = useState<string | null>(null);
  const [invitedEmailOut, setInvitedEmailOut] = useState<string | null>(null);

  // Per-row inline account status confirmation
  const [statusConfirmTarget, setStatusConfirmTarget] = useState<{
    userId: string;
    nextStatus: 'ACTIVE' | 'SUSPENDED';
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');

  // Franchise compliance form state (for expanded franchise partner)
  const [editingComplianceId, setEditingComplianceId] = useState<string | null>(null);
  const [fcAgreementCode, setFcAgreementCode] = useState('');
  const [fcAgreementStatus, setFcAgreementStatus] =
    useState<(typeof FRANCHISE_AGREEMENT_STATUSES)[number]>('PENDING');
  const [fcTrainingStatus, setFcTrainingStatus] =
    useState<(typeof FRANCHISE_TRAINING_STATUSES)[number]>('NOT_STARTED');
  const [fcInspectionOutcome, setFcInspectionOutcome] =
    useState<(typeof FRANCHISE_INSPECTION_OUTCOMES)[number]>('NOT_INSPECTED');
  const [fcTerritoryNotes, setFcTerritoryNotes] = useState('');
  const [fcCorrectiveNotes, setFcCorrectiveNotes] = useState('');
  const [fcFeeNotes, setFcFeeNotes] = useState('');

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    let active = true;
    const params = buildCursorQueryParams(nav, {
      partnerType: partnerTypeFilter,
      search,
    });

    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return portalApiRequest<{ items: PartnerDirectoryItem[]; pagination: CursorPaginationMeta }>(
          `/admin/partners?${params.toString()}`,
          { accessToken }
        );
      })
      .then((res) => {
        if (!active) return;
        setPartners(res.items);
        setPartnersPagination(res.pagination);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load partners');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified, partnerTypeFilter, search, nav, reloadTick]);

  async function handleInvitePartner(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !inviteEmail.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await portalApiRequest<{ inviteToken?: string; email: string }>('/admin/invites', {
        method: 'POST',
        accessToken,
        body: {
          email: inviteEmail.trim(),
          roleCode: inviteRole,
          districtIds: [],
        },
      });
      setInviteEmail('');
      setInviteTokenOut(res.inviteToken ?? null);
      setInvitedEmailOut(res.email);
      setShowInviteForm(false);
      setStatusMsg(`Invitation created for ${res.email}.`);
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to send partner invite');
    } finally {
      setBusy(false);
    }
  }

  async function handleAccountStatus(userId: string, status: 'ACTIVE' | 'SUSPENDED') {
    if (!accessToken) return;
    if (statusReason.trim().length < 3) {
      setErrorMsg('Please enter an audit reason (at least 3 characters).');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/users/${userId}/status`, {
        method: 'PATCH',
        accessToken,
        body: { status, reason: statusReason.trim() },
      });
      setStatusConfirmTarget(null);
      setStatusReason('');
      setStatusMsg(`Partner account updated to ${status}.`);
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update partner account');
    } finally {
      setBusy(false);
    }
  }

  function openComplianceEditor(partner: PartnerDirectoryItem) {
    setEditingComplianceId(partner.userId);
    setFcAgreementCode(partner.franchiseCompliance?.agreementCode ?? '');
    setFcAgreementStatus(partner.franchiseCompliance?.agreementStatus ?? 'PENDING');
    setFcTrainingStatus(partner.franchiseCompliance?.trainingStatus ?? 'NOT_STARTED');
    setFcInspectionOutcome(partner.franchiseCompliance?.inspectionOutcome ?? 'NOT_INSPECTED');
    setFcTerritoryNotes(partner.franchiseCompliance?.territoryNotes ?? '');
    setFcCorrectiveNotes(partner.franchiseCompliance?.correctiveActionNotes ?? '');
    setFcFeeNotes(partner.franchiseCompliance?.feeRecordNotes ?? '');
  }

  async function handleSaveCompliance(event: FormEvent, userId: string) {
    event.preventDefault();
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/partners/${userId}/franchise-compliance`, {
        method: 'PUT',
        accessToken,
        body: {
          agreementCode: fcAgreementCode.trim() || undefined,
          agreementStatus: fcAgreementStatus,
          trainingStatus: fcTrainingStatus,
          inspectionOutcome: fcInspectionOutcome,
          territoryNotes: fcTerritoryNotes.trim() || undefined,
          correctiveActionNotes: fcCorrectiveNotes.trim() || undefined,
          feeRecordNotes: fcFeeNotes.trim() || undefined,
        },
      });
      setEditingComplianceId(null);
      setStatusMsg('Franchise compliance record saved.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to save franchise compliance');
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

  const franchiseCount = partners.filter((p) => p.partnerType === 'FRANCHISE').length;
  const independentCount = partners.filter((p) => p.partnerType === 'INDEPENDENT').length;
  const totalPublishedFarms = partners.reduce((acc, p) => acc + p.publishedFarmsCount, 0);
  const activationUrl =
    inviteTokenOut && typeof window !== 'undefined'
      ? `${window.location.origin}/accept-invite?token=${encodeURIComponent(inviteTokenOut)}`
      : null;

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.adminEyebrow}
        title="Partner Network"
        subtitle="Manage TTPS Franchise Partners and Independent Network Partners in one directory. Independent partners always keep their own brand."
        icon={<HandshakeIcon size={20} weight="duotone" />}
        actions={
          <Button
            type="button"
            variant={showInviteForm ? 'secondary' : 'primary'}
            icon={<PlusIcon size={14} />}
            onClick={() => setShowInviteForm((v) => !v)}
          >
            {showInviteForm ? 'Close Invite Form' : 'Invite Partner'}
          </Button>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      {inviteTokenOut && (
        <ConsoleSection
          title={`Partner Invite Ready${invitedEmailOut ? ` · ${invitedEmailOut}` : ''}`}
          description="Share the one-click activation link or token below with the partner."
        >
          <div className="space-y-3">
            {activationUrl && (
              <div>
                <div className="mb-1 text-xs font-medium text-kumo-subtle">Activation Link</div>
                <ClipboardText text={activationUrl} size="base" />
              </div>
            )}
            <div>
              <div className="mb-1 text-xs font-medium text-kumo-subtle">Invite Token</div>
              <ClipboardText text={inviteTokenOut} size="base" />
            </div>
            <Button
              size="xs"
              variant="secondary"
              onClick={() => {
                setInviteTokenOut(null);
                setInvitedEmailOut(null);
              }}
            >
              Dismiss
            </Button>
          </div>
        </ConsoleSection>
      )}

      {showInviteForm && (
        <ConsoleSection
          title="Invite New Partner"
          description="Send a 72-hour onboarding invite for either a TTPS Franchise Partner or an Independent Network Partner."
        >
          <form onSubmit={handleInvitePartner} className="grid gap-3 sm:grid-cols-3 items-end">
            <Input
              label="Partner Email"
              type="email"
              required
              placeholder="partner@example.com"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
            />
            <div>
              <label className="mb-1.5 block text-sm font-medium text-kumo-default">
                Partner Type
              </label>
              <select
                value={inviteRole}
                onChange={(e) =>
                  setInviteRole(
                    e.target.value as 'FRANCHISE_PARTNER' | 'INDEPENDENT_PARTNER'
                  )
                }
                className="h-9 w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 text-sm text-kumo-default"
              >
                <option value="INDEPENDENT_PARTNER">Independent Network Partner</option>
                <option value="FRANCHISE_PARTNER">TTPS Franchise Partner</option>
              </select>
            </div>
            <Button
              type="submit"
              variant="primary"
              loading={busy}
              disabled={busy}
              icon={<UserPlusIcon size={15} />}
            >
              Send Partner Invite
            </Button>
          </form>
        </ConsoleSection>
      )}

      {/* Simple 4-Stat Overview */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Showing Partners', partners.length],
          ['TTPS Franchise', franchiseCount],
          ['Independent Brands', independentCount],
          ['Live Partner Farms', totalPublishedFarms],
        ].map(([label, value]) => (
          <LayerCard key={String(label)} className="p-4">
            <div className="text-xs font-medium text-kumo-subtle">{label}</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-kumo-strong">{value}</div>
          </LayerCard>
        ))}
      </div>

      {/* Filter Bar + Clean Partner Directory Table */}
      <ConsoleSection
        title="Partner Directory"
        description="Click Manage on any partner row to view their farms, contact details, account controls, or franchise compliance."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['', 'All'],
                ['FRANCHISE', 'Franchise'],
                ['INDEPENDENT', 'Independent'],
              ] as const
            ).map(([val, label]) => (
              <Button
                key={label}
                size="xs"
                variant={partnerTypeFilter === val ? 'primary' : 'secondary'}
                onClick={() => {
                  setPartnerTypeFilter(val);
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
              >
                {label}
              </Button>
            ))}
            <Input
              size="sm"
              type="text"
              placeholder="Search brand, name, email..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setNav((prev) => resetCursorNav(prev.limit));
              }}
            />
          </div>
        }
      >
        {loading && <ConsoleLoading label={t.common.loading} />}

        {!loading && partners.length === 0 ? (
          <p className="text-xs text-kumo-subtle">No partner organizations match the current filter.</p>
        ) : (
          <div className="space-y-3">
            <LayerCard className="overflow-hidden p-0">
              <Table>
                <Table.Header>
                  <Table.Row>
                    <Table.Head>Brand & Account</Table.Head>
                    <Table.Head>Partner Type</Table.Head>
                    <Table.Head>Status</Table.Head>
                    <Table.Head>Farms</Table.Head>
                    <Table.Head>Compliance</Table.Head>
                    <Table.Head>Manage</Table.Head>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {partners.map((partner) => {
                    const isExpanded = expandedPartnerId === partner.userId;
                    const complianceBadge = getComplianceBadge(partner);
                    const displayBrand =
                      partner.profile?.businessBrandName ||
                      partner.fullName ||
                      partner.email ||
                      'Unnamed Partner';

                    return (
                      <Table.Row key={partner.userId}>
                        <Table.Cell>
                          <div className="font-semibold text-kumo-strong">{displayBrand}</div>
                          <div className="text-[11px] text-kumo-subtle">
                            {partner.email || partner.phone}
                            {partner.profile?.contactPhone
                              ? ` · ${partner.profile.contactPhone}`
                              : ''}
                          </div>
                        </Table.Cell>
                        <Table.Cell>
                          <Badge variant={partner.partnerType === 'FRANCHISE' ? 'blue' : 'green'}>
                            {partner.partnerType === 'FRANCHISE'
                              ? 'Franchise'
                              : 'Independent Brand'}
                          </Badge>
                        </Table.Cell>
                        <Table.Cell>
                          <Badge
                            variant={
                              partner.accountStatus === 'ACTIVE'
                                ? 'green'
                                : partner.accountStatus === 'SUSPENDED'
                                  ? 'red'
                                  : 'neutral'
                            }
                          >
                            {partner.accountStatus}
                          </Badge>
                        </Table.Cell>
                        <Table.Cell className="text-xs tabular-nums text-kumo-default">
                          <span className="font-semibold">{partner.publishedFarmsCount}</span> live /{' '}
                          {partner.farmsCount} total
                        </Table.Cell>
                        <Table.Cell>
                          <Badge variant={complianceBadge.variant}>{complianceBadge.label}</Badge>
                        </Table.Cell>
                        <Table.Cell>
                          <Button
                            size="xs"
                            variant={isExpanded ? 'primary' : 'secondary'}
                            icon={
                              isExpanded ? (
                                <CaretUpIcon size={12} />
                              ) : (
                                <CaretDownIcon size={12} />
                              )
                            }
                            onClick={() => {
                              setExpandedPartnerId(isExpanded ? null : partner.userId);
                              setStatusConfirmTarget(null);
                              setEditingComplianceId(null);
                            }}
                          >
                            {isExpanded ? 'Hide Details' : 'Manage'}
                          </Button>
                        </Table.Cell>
                      </Table.Row>
                    );
                  })}
                </Table.Body>
              </Table>
            </LayerCard>
            <CursorPaginationBar
              itemCount={partners.length}
              pagination={partnersPagination}
              nav={nav}
              loading={loading}
              itemLabel="partners"
              onChange={setNav}
            />

            {/* Focused Selected Partner Management Drawer */}
            {expandedPartnerId &&
              (() => {
                const partner = partners.find((p) => p.userId === expandedPartnerId);
                if (!partner) return null;
                const displayBrand =
                  partner.profile?.businessBrandName ||
                  partner.fullName ||
                  partner.email ||
                  'Unnamed Partner';
                const isStatusConfirmOpen = statusConfirmTarget?.userId === partner.userId;
                const isEditingCompliance = editingComplianceId === partner.userId;

                return (
                  <LayerCard className="border-emerald-700/30">
                    <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-kumo-strong">
                          {displayBrand}
                        </span>
                        <Badge variant={partner.partnerType === 'FRANCHISE' ? 'blue' : 'green'}>
                          {partner.partnerType === 'FRANCHISE'
                            ? 'TTPS Franchise Partner'
                            : 'Independent Network Partner'}
                        </Badge>
                        <Badge variant={partner.accountStatus === 'ACTIVE' ? 'green' : 'red'}>
                          {partner.accountStatus}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {partner.accountStatus === 'ACTIVE' ? (
                          <Button
                            size="xs"
                            variant="secondary-destructive"
                            disabled={busy}
                            icon={<ShieldWarningIcon size={13} />}
                            onClick={() => {
                              setStatusConfirmTarget({
                                userId: partner.userId,
                                nextStatus: 'SUSPENDED',
                              });
                              setStatusReason('');
                            }}
                          >
                            Suspend Account
                          </Button>
                        ) : (
                          <Button
                            size="xs"
                            variant="primary"
                            disabled={busy}
                            icon={<CheckCircleIcon size={13} />}
                            onClick={() => {
                              setStatusConfirmTarget({
                                userId: partner.userId,
                                nextStatus: 'ACTIVE',
                              });
                              setStatusReason('');
                            }}
                          >
                            Reactivate Account
                          </Button>
                        )}
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() => setExpandedPartnerId(null)}
                        >
                          Close
                        </Button>
                      </div>
                    </LayerCard.Secondary>

                    <LayerCard.Primary className="space-y-4 text-xs">
                      {isStatusConfirmOpen && (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
                          <span className="font-semibold text-amber-900">
                            {statusConfirmTarget.nextStatus === 'SUSPENDED'
                              ? 'Confirm suspension reason:'
                              : 'Confirm reactivation reason:'}
                          </span>
                          <input
                            type="text"
                            value={statusReason}
                            onChange={(e) => setStatusReason(e.target.value)}
                            placeholder="Required audit reason (min 3 chars)..."
                            className="h-8 flex-1 min-w-[220px] rounded border border-amber-300 bg-white px-2.5 text-xs text-kumo-default"
                          />
                          <Button
                            size="xs"
                            variant={
                              statusConfirmTarget.nextStatus === 'SUSPENDED'
                                ? 'destructive'
                                : 'primary'
                            }
                            disabled={busy}
                            onClick={() =>
                              handleAccountStatus(
                                partner.userId,
                                statusConfirmTarget.nextStatus
                              )
                            }
                          >
                            Confirm
                          </Button>
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() => {
                              setStatusConfirmTarget(null);
                              setStatusReason('');
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      )}

                      {/* A. Profile & Contact */}
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 rounded-lg border border-kumo-fill bg-kumo-elevated p-3">
                        <div>
                          <div className="text-[11px] text-kumo-subtle">Login Email / Phone</div>
                          <div className="font-medium text-kumo-strong">
                            {partner.email || partner.phone || '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-kumo-subtle">Public Business Contact</div>
                          <div className="font-medium text-kumo-strong">
                            {partner.profile?.contactEmail ||
                              partner.profile?.contactPhone ||
                              'Not set yet'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-kumo-subtle">Website</div>
                          <div className="font-medium text-kumo-strong truncate">
                            {partner.profile?.websiteUrl || 'Not set'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-kumo-subtle">Brand Rule</div>
                          <div className="font-medium text-kumo-strong">
                            {partner.partnerType === 'INDEPENDENT'
                              ? 'Retains independent brand name'
                              : 'Operates under TTPS Franchise'}
                          </div>
                        </div>
                      </div>

                      {partner.profile?.description && (
                        <p className="text-kumo-default">{partner.profile.description}</p>
                      )}

                      {/* B. Partner Farms */}
                      <div className="space-y-2">
                        <div className="font-semibold text-kumo-strong">
                          Partner Farms ({partner.farms.length})
                        </div>
                        {partner.farms.length === 0 ? (
                          <p className="text-kumo-subtle">No farms created by this partner yet.</p>
                        ) : (
                          <div className="grid gap-2 sm:grid-cols-2">
                            {partner.farms.map((farm) => (
                              <Link
                                key={farm.id}
                                href={`/admin/farms/${farm.id}`}
                                className="flex items-center justify-between gap-2 rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 hover:border-emerald-700"
                              >
                                <div className="min-w-0">
                                  <div className="truncate font-semibold text-kumo-strong">
                                    {farm.name}
                                  </div>
                                  <div className="text-[11px] text-kumo-subtle">
                                    {pickBilingualText(
                                      { en: farm.district.nameEn, ta: farm.district.nameTa },
                                      locale
                                    )}
                                  </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <FarmStatusBadge
                                    status={farm.status}
                                    label={t.farmerPortal.farms.statuses[farm.status]}
                                  />
                                  <ArrowSquareOutIcon size={13} className="text-kumo-subtle" />
                                </div>
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* C. Franchise Agreement & Compliance (FRANCHISE ONLY) */}
                      {partner.partnerType === 'FRANCHISE' && (
                        <div className="space-y-3 rounded-lg border border-kumo-fill bg-kumo-elevated p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-kumo-strong">
                                Franchise Compliance:
                              </span>
                              <Badge variant="neutral">
                                {
                                  AGREEMENT_LABELS[
                                    partner.franchiseCompliance?.agreementStatus ?? 'PENDING'
                                  ]
                                }
                              </Badge>
                              <Badge variant="neutral">
                                {
                                  TRAINING_LABELS[
                                    partner.franchiseCompliance?.trainingStatus ?? 'NOT_STARTED'
                                  ]
                                }
                              </Badge>
                              <Badge variant="neutral">
                                {
                                  INSPECTION_LABELS[
                                    partner.franchiseCompliance?.inspectionOutcome ?? 'NOT_INSPECTED'
                                  ]
                                }
                              </Badge>
                            </div>
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={() =>
                                isEditingCompliance
                                  ? setEditingComplianceId(null)
                                  : openComplianceEditor(partner)
                              }
                            >
                              {isEditingCompliance ? 'Close Editor' : 'Edit Compliance'}
                            </Button>
                          </div>

                          {isEditingCompliance && (
                            <form
                              onSubmit={(e) => handleSaveCompliance(e, partner.userId)}
                              className="space-y-3 border-t border-kumo-fill pt-3"
                            >
                              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                <Input
                                  label="Agreement Code"
                                  type="text"
                                  className="w-full min-w-0"
                                  placeholder="FR-TN-2026-01"
                                  value={fcAgreementCode}
                                  onChange={(e) => setFcAgreementCode(e.target.value)}
                                />
                                <div className="min-w-0">
                                  <label className="mb-1 block text-xs font-medium text-kumo-subtle">
                                    Agreement Status
                                  </label>
                                  <select
                                    value={fcAgreementStatus}
                                    onChange={(e) =>
                                      setFcAgreementStatus(
                                        e.target
                                          .value as (typeof FRANCHISE_AGREEMENT_STATUSES)[number]
                                      )
                                    }
                                    className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-2 text-xs text-kumo-default"
                                  >
                                    {FRANCHISE_AGREEMENT_STATUSES.map((s) => (
                                      <option key={s} value={s}>
                                        {AGREEMENT_LABELS[s]}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="min-w-0">
                                  <label className="mb-1 block text-xs font-medium text-kumo-subtle">
                                    Training Status
                                  </label>
                                  <select
                                    value={fcTrainingStatus}
                                    onChange={(e) =>
                                      setFcTrainingStatus(
                                        e.target
                                          .value as (typeof FRANCHISE_TRAINING_STATUSES)[number]
                                      )
                                    }
                                    className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-2 text-xs text-kumo-default"
                                  >
                                    {FRANCHISE_TRAINING_STATUSES.map((s) => (
                                      <option key={s} value={s}>
                                        {TRAINING_LABELS[s]}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="min-w-0">
                                  <label className="mb-1 block text-xs font-medium text-kumo-subtle">
                                    Inspection Outcome
                                  </label>
                                  <select
                                    value={fcInspectionOutcome}
                                    onChange={(e) =>
                                      setFcInspectionOutcome(
                                        e.target
                                          .value as (typeof FRANCHISE_INSPECTION_OUTCOMES)[number]
                                      )
                                    }
                                    className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-2 text-xs text-kumo-default"
                                  >
                                    {FRANCHISE_INSPECTION_OUTCOMES.map((s) => (
                                      <option key={s} value={s}>
                                        {INSPECTION_LABELS[s]}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                              <div className="grid gap-3 sm:grid-cols-3">
                                <Input
                                  label="Territory Scope Note"
                                  type="text"
                                  className="w-full min-w-0"
                                  value={fcTerritoryNotes}
                                  onChange={(e) => setFcTerritoryNotes(e.target.value)}
                                />
                                <Input
                                  label="Corrective Actions"
                                  type="text"
                                  className="w-full min-w-0"
                                  value={fcCorrectiveNotes}
                                  onChange={(e) => setFcCorrectiveNotes(e.target.value)}
                                />
                                <Input
                                  label="Fee Record Reference"
                                  type="text"
                                  className="w-full min-w-0"
                                  value={fcFeeNotes}
                                  onChange={(e) => setFcFeeNotes(e.target.value)}
                                />
                              </div>
                              <Button type="submit" size="xs" variant="primary" disabled={busy}>
                                Save Compliance Record
                              </Button>
                            </form>
                          )}
                        </div>
                      )}
                    </LayerCard.Primary>
                  </LayerCard>
                );
              })()}
          </div>
        )}
      </ConsoleSection>
    </div>
  );
}

export default function AdminPartnersPage() {
  return (
    <OpsShell mode="admin">
      {({ locale, accessToken, actor, authLoading }) => (
        <AdminPartnersInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
