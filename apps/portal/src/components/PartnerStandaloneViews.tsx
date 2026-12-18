'use client';

import { Badge, Button, Input, InputArea, LayerCard } from '@cloudflare/kumo';
import {
  ArrowLeftIcon,
  CalendarCheckIcon,
  ClockIcon,
  EyeIcon,
  LockKeyIcon,
  PlusIcon,
  QrCodeIcon,
  ShieldCheckIcon,
  SignOutIcon,
  SparkleIcon,
  TrashIcon,
  UserCircleIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import {
  CursorPaginatedResult,
  FarmStatus,
  GOVERNANCE_PRIORITIES,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useCallback, useEffect, useState } from 'react';
import {
  formatBookingStatusLabel,
  formatTicketPriorityLabel,
  formatTicketStatusLabel,
} from '../lib/ops-labels';
import { ApiErrorPayload, clearPortalTokens, portalApiRequest } from '../lib/portal-api';
import { BookingDetailModal } from './BookingDetailModal';
import { PayoutProfileCard } from './PayoutProfileCard';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
} from './CursorPaginationBar';
import {
  BookingStatusBadge,
  ConsoleAlert,
  ConsoleEmpty,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsolePasswordField,
  ConsoleSection,
} from './KumoConsolePrimitives';
import { OwnerBookingManager } from './OwnerBookingManager';
import { PartnerShell } from './PartnerWorkspace';

function formatTodayIsoIndia(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function PartnerProfileView({ mode }: { mode: 'franchise' | 'partner' }) {
  return (
    <PartnerShell mode={mode}>
      {({ accessToken }) => <PartnerProfileInner mode={mode} accessToken={accessToken} />}
    </PartnerShell>
  );
}

function PartnerProfileInner({
  mode,
  accessToken,
}: {
  mode: 'franchise' | 'partner';
  accessToken: string | null;
}) {
  const apiPrefix = mode === 'franchise' ? '/franchise' : '/partner';
  const baseHref = mode === 'franchise' ? '/franchise' : '/partner';

  const [brandName, setBrandName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [description, setDescription] = useState('');
  const [compliance, setCompliance] = useState<{
    agreementCode: string | null;
    agreementStatus: string;
    trainingStatus: string;
    inspectionOutcome: string;
    territoryNotes: string | null;
    correctiveActionNotes: string | null;
    feeRecordNotes: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return portalApiRequest<{
          businessBrandName: string;
          contactEmail: string | null;
          contactPhone: string | null;
          websiteUrl: string | null;
          description: string | null;
          franchiseCompliance?: typeof compliance;
        }>(`${apiPrefix}/profile`, { accessToken });
      })
      .then((prof) => {
        if (!active) return;
        setBrandName(prof.businessBrandName || '');
        setContactEmail(prof.contactEmail || '');
        setContactPhone(prof.contactPhone || '');
        setWebsiteUrl(prof.websiteUrl || '');
        setDescription(prof.description || '');
        setCompliance(prof.franchiseCompliance ?? null);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load profile');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, apiPrefix]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`${apiPrefix}/profile`, {
        method: 'PUT',
        accessToken,
        body: {
          businessBrandName: brandName.trim(),
          contactEmail: contactEmail.trim() || null,
          contactPhone: contactPhone.trim() || null,
          websiteUrl: websiteUrl.trim() || null,
          description: description.trim() || null,
        },
      });
      setStatusMsg('Business profile updated and synced to your farm listings.');
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to save profile');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={mode === 'partner' ? 'Independent Brand' : 'TTPS Franchise'}
        title={mode === 'partner' ? 'Brand Identity Profile' : 'Franchise Profile & Compliance'}
        subtitle={
          mode === 'partner'
            ? 'Your business brand name, public description, and website link appear on your farm pages while keeping your account email private.'
            : 'Manage your franchise contact details and review TTPS Admin compliance records.'
        }
        icon={<UserCircleIcon size={20} weight="duotone" />}
        actions={
          <ConsoleLinkButton href={baseHref} variant="secondary">
            <ArrowLeftIcon size={14} />
            <span>Back to Overview</span>
          </ConsoleLinkButton>
        }
      />

      {loading && <ConsoleLoading label="Loading profile..." />}
      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      <ConsoleSection title={mode === 'partner' ? 'Independent Brand Details' : 'Franchise Details'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Business / Brand Name"
              type="text"
              required
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
            />
            <Input
              label="Account Contact Email (Private)"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
            />
            <Input
              label="Account Contact Phone (Private)"
              type="tel"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
            />
            <Input
              label="Public Website URL"
              type="url"
              placeholder="https://..."
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
            />
          </div>
          <InputArea
            rows={3}
            label="Public Brand Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <Button type="submit" variant="primary" loading={busy} disabled={busy}>
            Save Business Profile
          </Button>
        </form>
      </ConsoleSection>

      {mode === 'franchise' && (
        <ConsoleSection
          title="Franchise Agreement, Training & Compliance"
          description="Official agreement, training, inspection, and territory records maintained by TTPS Admin."
        >
          {!compliance ? (
            <p className="text-xs text-kumo-subtle">
              Franchise agreement and compliance records are pending initial setup by TTPS Admin.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-kumo-fill bg-kumo-elevated p-3 space-y-1">
                  <div className="text-kumo-subtle">Agreement</div>
                  <div className="font-semibold text-kumo-strong">
                    {compliance.agreementStatus}
                    {compliance.agreementCode ? ` (${compliance.agreementCode})` : ''}
                  </div>
                </div>
                <div className="rounded-lg border border-kumo-fill bg-kumo-elevated p-3 space-y-1">
                  <div className="text-kumo-subtle">Training</div>
                  <div className="font-semibold text-kumo-strong">
                    {compliance.trainingStatus.replace(/_/g, ' ')}
                  </div>
                </div>
                <div className="rounded-lg border border-kumo-fill bg-kumo-elevated p-3 space-y-1">
                  <div className="text-kumo-subtle">Inspection Outcome</div>
                  <div className="font-semibold text-kumo-strong">
                    {compliance.inspectionOutcome.replace(/_/g, ' ')}
                  </div>
                </div>
              </div>
              {compliance.territoryNotes && (
                <div className="rounded-lg border border-kumo-fill bg-kumo-base p-3">
                  <span className="font-semibold text-kumo-strong">Territory Notes: </span>
                  <span className="text-kumo-default">{compliance.territoryNotes}</span>
                </div>
              )}
              {compliance.correctiveActionNotes && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900">
                  <span className="font-semibold">Corrective Actions: </span>
                  <span>{compliance.correctiveActionNotes}</span>
                </div>
              )}
              {compliance.feeRecordNotes && (
                <div className="rounded-lg border border-kumo-fill bg-kumo-base p-3">
                  <span className="font-semibold text-kumo-strong">Fee Notes: </span>
                  <span className="text-kumo-default">{compliance.feeRecordNotes}</span>
                </div>
              )}
            </div>
          )}
        </ConsoleSection>
      )}

      <PayoutProfileCard accessToken={accessToken} />
    </div>
  );
}

interface PartnerBookingItem {
  id: string;
  bookingCode: string;
  status: string;
  guestCount: number;
  farmerNetPaise: number;
  totalPayablePaise: number;
  farm: { id: string; name: string; nameTa: string | null };
  experience: { id: string; titleEn: string; titleTa: string | null };
  slot: { slotDate: string; startTime: string; endTime: string };
  customer: { id: string; fullName: string | null };
  payments: Array<{ provider: string; status: string }>;
  qrPass: { passCode: string; status: string } | null;
}

export function PartnerAllBookingsView({ mode }: { mode: 'franchise' | 'partner' }) {
  return (
    <PartnerShell mode={mode}>
      {({ locale, accessToken }) => (
        <PartnerAllBookingsInner mode={mode} locale={locale} accessToken={accessToken} />
      )}
    </PartnerShell>
  );
}

function PartnerAllBookingsInner({
  mode,
  locale,
  accessToken,
}: {
  mode: 'franchise' | 'partner';
  locale: SupportedLocale;
  accessToken: string | null;
}) {
  const apiPrefix = mode === 'franchise' ? '/franchise' : '/partner';
  const baseHref = mode === 'franchise' ? '/franchise' : '/partner';

  const [farms, setFarms] = useState<Array<{ id: string; name: string; nameTa: string | null }>>([]);
  const [data, setData] = useState<CursorPaginatedResult<PartnerBookingItem> | null>(null);
  const [farmFilter, setFarmFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [datePreset, setDatePreset] = useState<'all' | 'today' | 'upcoming' | 'custom'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [nav, setNav] = useState<CursorNavState>(() => resetCursorNav(20));
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    if (!accessToken) return;
    if (fromDate && toDate && toDate < fromDate) {
      setErrorMsg('End date must be on or after start date.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = buildCursorQueryParams(nav, {
        farmId: farmFilter || undefined,
        status: statusFilter || undefined,
        search: searchQuery || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      }).toString();
      const [bookingsRes, farmRows] = await Promise.all([
        portalApiRequest<CursorPaginatedResult<PartnerBookingItem>>(
          `${apiPrefix}/bookings?${qs}`,
          { accessToken }
        ),
        farms.length > 0
          ? Promise.resolve(farms)
          : portalApiRequest<Array<{ id: string; name: string; nameTa: string | null }>>(
              `${apiPrefix}/farms`,
              { accessToken }
            ),
      ]);
      setData(bookingsRes);
      if (farms.length === 0) setFarms(farmRows);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to load partner bookings');
    } finally {
      setLoading(false);
    }
  }, [accessToken, apiPrefix, farmFilter, farms, fromDate, nav, searchQuery, statusFilter, toDate]);

  useEffect(() => {
    const t = Promise.resolve().then(() => {
      void loadBookings();
    });
    void t;
  }, [loadBookings]);

  const items = data?.items ?? [];

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={mode === 'partner' ? 'Independent Brand' : 'TTPS Franchise'}
        title="All Bookings"
        subtitle="Filter bookings across your partner farms by visit date, stage, or guest name."
        icon={<CalendarCheckIcon size={20} weight="duotone" />}
        actions={
          <div className="flex flex-wrap gap-2">
            <ConsoleLinkButton href={`${baseHref}/qr`} variant="primary">
              <QrCodeIcon size={14} weight="duotone" />
              <span>QR Scanner</span>
            </ConsoleLinkButton>
            <ConsoleLinkButton href={`${baseHref}/slots`} variant="secondary">
              <ClockIcon size={14} weight="duotone" />
              <span>Packages &amp; Slots</span>
            </ConsoleLinkButton>
          </div>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}

      <ConsoleSection title="Filter Bookings">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', 'All Dates'],
                ['today', 'Today'],
                ['upcoming', 'Upcoming'],
              ] as const
            ).map(([preset, label]) => (
              <Button
                key={preset}
                size="sm"
                variant={datePreset === preset ? 'primary' : 'secondary'}
                onClick={() => {
                  const today = formatTodayIsoIndia();
                  setDatePreset(preset);
                  if (preset === 'all') {
                    setFromDate('');
                    setToDate('');
                  } else if (preset === 'today') {
                    setFromDate(today);
                    setToDate(today);
                  } else {
                    setFromDate(today);
                    setToDate('');
                  }
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
              >
                {label}
              </Button>
            ))}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                aria-label="Visit from date"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setDatePreset('custom');
                  setFromDate(e.target.value);
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
                className="h-9 rounded-lg border border-kumo-fill bg-kumo-base px-2.5 text-xs text-kumo-default"
              />
              <span className="text-kumo-subtle">to</span>
              <input
                aria-label="Visit to date"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setDatePreset('custom');
                  setToDate(e.target.value);
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
                className="h-9 rounded-lg border border-kumo-fill bg-kumo-base px-2.5 text-xs text-kumo-default"
              />
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSearchQuery(searchInput.trim());
              setNav((prev) => resetCursorNav(prev.limit));
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <select
              value={farmFilter}
              onChange={(e) => {
                setFarmFilter(e.target.value);
                setNav((prev) => resetCursorNav(prev.limit));
              }}
              className="h-9 rounded-lg border border-kumo-fill bg-kumo-base px-3 text-xs text-kumo-default"
            >
              <option value="">All Partner Farms</option>
              {farms.map((f) => (
                <option key={f.id} value={f.id}>
                  {pickBilingualText({ en: f.name, ta: f.nameTa }, locale)}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setNav((prev) => resetCursorNav(prev.limit));
              }}
              className="h-9 rounded-lg border border-kumo-fill bg-kumo-base px-3 text-xs text-kumo-default"
            >
              <option value="">All Stages</option>
              {[
                'ARRIVAL_RESERVED',
                'CONFIRMED',
                'CHECKED_IN',
                'COMPLETED',
                'CANCELLED',
                'EXPIRED',
                'REFUNDED',
              ].map((st) => (
                <option key={st} value={st}>
                  {formatBookingStatusLabel(st)}
                </option>
              ))}
            </select>
            <Input
              aria-label="Search bookings"
              type="text"
              placeholder="Booking code, guest, pass..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            <Button type="submit" size="sm" variant="secondary">
              Search
            </Button>
          </form>
        </div>
      </ConsoleSection>

      <LayerCard>
        <LayerCard.Secondary className="text-sm font-semibold text-kumo-strong">
          Partner Bookings ({data?.pagination.total ?? items.length})
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-3">
          {loading && !data ? (
            <ConsoleLoading label="Loading bookings..." />
          ) : items.length === 0 ? (
            <ConsoleEmpty
              icon={<CalendarCheckIcon size={28} className="text-kumo-subtle" />}
              title="No bookings match your filters"
              description="Try adjusting the date range, farm, or booking stage filter."
            />
          ) : (
            <div className="space-y-2">
              {items.map((b) => (
                <div
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-kumo-fill bg-kumo-elevated px-3.5 py-2.5 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-kumo-strong">
                        {b.bookingCode}
                      </span>
                      <BookingStatusBadge status={b.status} />
                      <span>
                        {b.customer.fullName || 'Guest'} ({b.guestCount})
                      </span>
                    </div>
                    <div className="text-kumo-subtle">
                      {b.slot.slotDate.slice(0, 10)} · {b.slot.startTime}–{b.slot.endTime} ·{' '}
                      {pickBilingualText({ en: b.farm.name, ta: b.farm.nameTa }, locale)} —{' '}
                      {pickBilingualText(
                        { en: b.experience.titleEn, ta: b.experience.titleTa },
                        locale
                      )}{' '}
                      · Net ₹{(b.farmerNetPaise / 100).toFixed(0)}
                    </div>
                  </div>
                  <Button
                    size="xs"
                    variant="secondary"
                    icon={<EyeIcon size={14} />}
                    onClick={() => setSelectedBookingId(b.id)}
                  >
                    View
                  </Button>
                </div>
              ))}
            </div>
          )}

          <CursorPaginationBar
            itemCount={items.length}
            pagination={data?.pagination}
            nav={nav}
            loading={loading}
            onChange={setNav}
            itemLabel="bookings"
          />
        </LayerCard.Primary>
      </LayerCard>

      {accessToken && selectedBookingId && (
        <BookingDetailModal
          bookingId={selectedBookingId}
          accessToken={accessToken}
          locale={locale}
          roleMode="owner"
          onClose={() => setSelectedBookingId(null)}
          onStatusChanged={() => void loadBookings()}
        />
      )}
    </div>
  );
}

export function PartnerAllSlotsView({ mode }: { mode: 'franchise' | 'partner' }) {
  return (
    <PartnerShell mode={mode}>
      {({ locale, accessToken }) => (
        <PartnerAllSlotsInner mode={mode} locale={locale} accessToken={accessToken} />
      )}
    </PartnerShell>
  );
}

function PartnerAllSlotsInner({
  mode,
  locale,
  accessToken,
}: {
  mode: 'franchise' | 'partner';
  locale: SupportedLocale;
  accessToken: string | null;
}) {
  const apiPrefix = mode === 'franchise' ? '/franchise' : '/partner';
  const baseHref = mode === 'franchise' ? '/franchise' : '/partner';
  const [farms, setFarms] = useState<Array<{ id: string; name: string; nameTa: string | null; status: string }>>([]);
  const [selectedFarmId, setSelectedFarmId] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return portalApiRequest<Array<{ id: string; name: string; nameTa: string | null; status: string }>>(
          `${apiPrefix}/farms`,
          { accessToken }
        );
      })
      .then((rows) => {
        if (!active) return;
        setFarms(rows);
        if (rows.length > 0) {
          const preferred = rows.find((f) => f.status === 'PUBLISHED') ?? rows[0]!;
          setSelectedFarmId((prev) => prev || preferred.id);
        }
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load farms');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, apiPrefix]);

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={mode === 'partner' ? 'Independent Brand' : 'TTPS Franchise'}
        title="Packages & Availability Slots"
        subtitle="Manage experience packages, open calendar dates, bulk-generate schedules, and respond to group requests."
        icon={<ClockIcon size={20} weight="duotone" />}
        actions={
          <ConsoleLinkButton href={`${baseHref}/bookings`} variant="secondary">
            <span>View All Bookings</span>
          </ConsoleLinkButton>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {loading && <ConsoleLoading label="Loading partner farms..." />}

      {!loading && farms.length === 0 ? (
        <ConsoleEmpty
          icon={<ClockIcon size={28} className="text-kumo-subtle" />}
          title="No Partner Farms Yet"
          description="Create a partner farm draft on your Overview page first."
          action={
            <ConsoleLinkButton href={baseHref} variant="primary">
              Go to Overview
            </ConsoleLinkButton>
          }
        />
      ) : (
        farms.length > 0 && (
          <>
            <LayerCard>
              <LayerCard.Primary className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <label
                    htmlFor="partner-slots-farm"
                    className="block text-xs font-semibold text-kumo-strong"
                  >
                    Select Partner Farm
                  </label>
                  <p className="text-xs text-kumo-subtle">
                    Farms must be Published before opening booking slots.
                  </p>
                </div>
                <select
                  id="partner-slots-farm"
                  value={selectedFarmId}
                  onChange={(e) => setSelectedFarmId(e.target.value)}
                  className="min-w-[240px] rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-xs font-medium text-kumo-strong"
                >
                  {farms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {pickBilingualText({ en: f.name, ta: f.nameTa }, locale)} ({f.status})
                    </option>
                  ))}
                </select>
              </LayerCard.Primary>
            </LayerCard>
            {selectedFarmId && accessToken && (
              <OwnerBookingManager farmId={selectedFarmId} locale={locale} accessToken={accessToken} />
            )}
          </>
        )
      )}
    </div>
  );
}

interface EditableChildItem {
  nameEn: string;
  nameTa: string;
  descriptionEn: string;
  mealType?: string;
}

export function PartnerOfferingsEditor({
  mode,
  farmId,
}: {
  mode: 'franchise' | 'partner';
  farmId: string;
}) {
  return (
    <PartnerShell mode={mode}>
      {({ locale, accessToken }) => (
        <PartnerOfferingsInner
          mode={mode}
          farmId={farmId}
          locale={locale}
          accessToken={accessToken}
        />
      )}
    </PartnerShell>
  );
}

function PartnerOfferingsInner({
  mode,
  farmId,
  locale,
  accessToken,
}: {
  mode: 'franchise' | 'partner';
  farmId: string;
  locale: SupportedLocale;
  accessToken: string | null;
}) {
  const apiPrefix = mode === 'franchise' ? '/franchise' : '/partner';
  const baseHref = mode === 'franchise' ? '/franchise' : '/partner';
  const [farmName, setFarmName] = useState('Partner Farm');
  const [farmStatus, setFarmStatus] = useState<FarmStatus>('DRAFT');
  const [presets, setPresets] = useState<
    Array<{
      id: string;
      category: 'FARM_CATEGORY' | 'ACTIVITY_TAG' | 'FACILITY_PRESET';
      labelEn: string;
      labelTa: string | null;
    }>
  >([]);
  const [activities, setActivities] = useState<EditableChildItem[]>([]);
  const [facilities, setFacilities] = useState<EditableChildItem[]>([]);
  const [foodItems, setFoodItems] = useState<EditableChildItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return Promise.all([
          portalApiRequest<{
            name: string;
            status: FarmStatus;
            activities?: Array<{ nameEn: string; nameTa: string | null; descriptionEn: string | null }>;
            facilities?: Array<{ nameEn: string; nameTa: string | null; descriptionEn: string | null }>;
            foodItems?: Array<{
              nameEn: string;
              nameTa: string | null;
              descriptionEn: string | null;
              mealType: string | null;
            }>;
          }>(`${apiPrefix}/farms/${farmId}`, { accessToken }),
          portalApiRequest<
            Array<{
              id: string;
              category: 'FARM_CATEGORY' | 'ACTIVITY_TAG' | 'FACILITY_PRESET';
              labelEn: string;
              labelTa: string | null;
            }>
          >('/public/catalogues', {}).catch(() => []),
        ]);
      })
      .then(([res, catalogueRows]) => {
        if (!active) return;
        setFarmName(res.name);
        setFarmStatus(res.status);
        setPresets(catalogueRows);
        setActivities(
          (res.activities ?? []).map((a) => ({
            nameEn: a.nameEn,
            nameTa: a.nameTa ?? '',
            descriptionEn: a.descriptionEn ?? '',
          }))
        );
        setFacilities(
          (res.facilities ?? []).map((f) => ({
            nameEn: f.nameEn,
            nameTa: f.nameTa ?? '',
            descriptionEn: f.descriptionEn ?? '',
          }))
        );
        setFoodItems(
          (res.foodItems ?? []).map((m) => ({
            nameEn: m.nameEn,
            nameTa: m.nameTa ?? '',
            descriptionEn: m.descriptionEn ?? '',
            mealType: m.mealType ?? '',
          }))
        );
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load offerings');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, apiPrefix, farmId]);

  const editable =
    farmStatus === 'DRAFT' || farmStatus === 'CORRECTION_REQUESTED' || farmStatus === 'PUBLISHED';

  async function saveSection(kind: 'activities' | 'facilities' | 'food-items') {
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const source =
        kind === 'activities' ? activities : kind === 'facilities' ? facilities : foodItems;
      const items = source
        .filter((item) => item.nameEn.trim().length > 0 || item.nameTa.trim().length > 0)
        .map((item) => ({
          ...(item.nameEn.trim() ? { nameEn: item.nameEn.trim() } : {}),
          ...(item.nameTa.trim() ? { nameTa: item.nameTa.trim() } : {}),
          ...(kind === 'food-items'
            ? item.mealType?.trim()
              ? { mealType: item.mealType.trim() }
              : {}
            : item.descriptionEn.trim()
              ? { descriptionEn: item.descriptionEn.trim() }
              : {}),
        }));
      await portalApiRequest(`${apiPrefix}/farms/${farmId}/${kind}`, {
        method: 'PUT',
        accessToken,
        body: { items },
      });
      setStatusMsg(`Saved ${kind.replace('-', ' ')} for ${farmName}.`);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to save offerings');
    } finally {
      setBusy(false);
    }
  }

  function renderList(
    title: string,
    kind: 'activities' | 'facilities' | 'food-items',
    list: EditableChildItem[],
    setter: (next: EditableChildItem[]) => void
  ) {
    const quickPresets =
      kind === 'activities'
        ? presets.filter((p) => p.category === 'ACTIVITY_TAG')
        : kind === 'facilities'
          ? presets.filter((p) => p.category === 'FACILITY_PRESET')
          : [];
    return (
      <ConsoleSection
        title={`${title} (${list.length})`}
        actions={
          editable ? (
            <Button
              size="xs"
              variant="secondary"
              icon={<PlusIcon size={13} />}
              onClick={() =>
                setter([...list, { nameEn: '', nameTa: '', descriptionEn: '', mealType: '' }])
              }
            >
              Add Item
            </Button>
          ) : undefined
        }
      >
        {quickPresets.length > 0 && editable && (
          <div className="mb-3 space-y-1.5 rounded-lg border border-kumo-fill bg-kumo-elevated p-3">
            <div className="text-xs font-medium text-kumo-subtle">
              Quick Pick (tap to add common options):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {quickPresets.map((preset) => {
                const alreadyAdded = list.some(
                  (r) => r.nameEn.trim().toLowerCase() === preset.labelEn.trim().toLowerCase()
                );
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={alreadyAdded}
                    onClick={() =>
                      setter([
                        ...list,
                        {
                          nameEn: preset.labelEn,
                          nameTa: preset.labelTa ?? '',
                          descriptionEn: '',
                          mealType: '',
                        },
                      ])
                    }
                    className={
                      alreadyAdded
                        ? 'rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 opacity-75'
                        : 'rounded-full border border-kumo-fill bg-kumo-base px-2.5 py-1 text-xs text-kumo-default hover:border-emerald-500 hover:bg-emerald-50'
                    }
                  >
                    {alreadyAdded ? '✓ ' : '+ '}
                    {pickBilingualText({ en: preset.labelEn, ta: preset.labelTa }, locale)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {list.length === 0 ? (
          <p className="text-xs text-kumo-subtle">No items added yet.</p>
        ) : (
          <div className="space-y-3">
            {list.map((item, idx) => (
              <div
                key={idx}
                className="grid gap-2 rounded-lg border border-kumo-fill bg-kumo-elevated p-3 sm:grid-cols-4 items-end"
              >
                <Input
                  label="Name (English)"
                  type="text"
                  disabled={!editable}
                  value={item.nameEn}
                  onChange={(e) => {
                    const next = [...list];
                    next[idx] = { ...item, nameEn: e.target.value };
                    setter(next);
                  }}
                />
                <Input
                  label="Name (Tamil, optional)"
                  type="text"
                  disabled={!editable}
                  value={item.nameTa}
                  onChange={(e) => {
                    const next = [...list];
                    next[idx] = { ...item, nameTa: e.target.value };
                    setter(next);
                  }}
                />
                <Input
                  label={kind === 'food-items' ? 'Meal / Details' : 'Short Description'}
                  type="text"
                  disabled={!editable}
                  value={kind === 'food-items' ? item.mealType ?? '' : item.descriptionEn}
                  onChange={(e) => {
                    const next = [...list];
                    next[idx] =
                      kind === 'food-items'
                        ? { ...item, mealType: e.target.value }
                        : { ...item, descriptionEn: e.target.value };
                    setter(next);
                  }}
                />
                {editable && (
                  <Button
                    size="xs"
                    variant="secondary-destructive"
                    icon={<TrashIcon size={13} />}
                    onClick={() => setter(list.filter((_, i) => i !== idx))}
                  >
                    Remove
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
        {editable && (
          <div className="pt-3">
            <Button
              size="sm"
              variant="primary"
              loading={busy}
              disabled={busy}
              onClick={() => void saveSection(kind)}
            >
              Save {title}
            </Button>
          </div>
        )}
      </ConsoleSection>
    );
  }

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={mode === 'partner' ? 'Independent Brand Farm' : 'TTPS Franchise Farm'}
        title={`${farmName} — Offerings & Menu`}
        subtitle="Manage guest activities, on-farm facilities, and traditional food items shown on your listing."
        icon={<SparkleIcon size={20} weight="duotone" />}
        actions={
          <ConsoleLinkButton href={`${baseHref}/farms/${farmId}`} variant="secondary">
            <ArrowLeftIcon size={14} />
            <span>Back to Farm Details</span>
          </ConsoleLinkButton>
        }
      />

      {!editable && !loading && (
        <ConsoleAlert
          variant="info"
          description={`Offerings are read-only while farm status is ${farmStatus}.`}
        />
      )}
      {loading && <ConsoleLoading label={getTranslations(locale).common.loading} />}
      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      {renderList('Activities', 'activities', activities, setActivities)}
      {renderList('Facilities', 'facilities', facilities, setFacilities)}
      {renderList('Food & Hospitality Menu', 'food-items', foodItems, setFoodItems)}
    </div>
  );
}

export function PartnerSupportView({ mode }: { mode: 'franchise' | 'partner' }) {
  return (
    <PartnerShell mode={mode}>
      {({ accessToken }) => <PartnerSupportInner mode={mode} accessToken={accessToken} />}
    </PartnerShell>
  );
}

function PartnerSupportInner({
  mode,
  accessToken,
}: {
  mode: 'franchise' | 'partner';
  accessToken: string | null;
}) {
  const apiPrefix = mode === 'franchise' ? '/franchise' : '/partner';
  const baseHref = mode === 'franchise' ? '/franchise' : '/partner';
  const [farms, setFarms] = useState<Array<{ id: string; name: string }>>([]);
  const [tickets, setTickets] = useState<
    Array<{
      id: string;
      kind: string;
      priority: string;
      status: string;
      subject: string;
      description: string;
      resolutionNotes: string | null;
      createdAt: string;
    }>
  >([]);
  const [kind, setKind] = useState<'MODERATION_APPEAL' | 'LISTING_QUALITY' | 'SAFETY_INCIDENT'>(
    'MODERATION_APPEAL'
  );
  const [priority, setPriority] = useState<(typeof GOVERNANCE_PRIORITIES)[number]>('MEDIUM');
  const [farmId, setFarmId] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    Promise.all([
      portalApiRequest<Array<{ id: string; name: string }>>(`${apiPrefix}/farms`, { accessToken }),
      portalApiRequest<typeof tickets>('/governance/tickets/mine', { accessToken }),
    ])
      .then(([farmRows, ticketRows]) => {
        if (!active) return;
        setFarms(farmRows);
        setTickets(ticketRows);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load support queue');
      });
    return () => {
      active = false;
    };
  }, [accessToken, apiPrefix, reloadTick]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest('/governance/tickets', {
        method: 'POST',
        accessToken,
        body: {
          kind,
          priority,
          subject: subject.trim(),
          description: description.trim(),
          farmId: farmId || undefined,
        },
      });
      setSubject('');
      setDescription('');
      setStatusMsg('Your support request has been sent to TTPS Staff & Admin.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to submit request');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={mode === 'partner' ? 'Independent Brand' : 'TTPS Franchise'}
        title="Appeals & Help Desk"
        subtitle="Appeal a farm review decision, request listing assistance, or report an operational concern to TTPS."
        icon={<WarningCircleIcon size={20} weight="duotone" />}
        actions={
          <ConsoleLinkButton href={baseHref} variant="secondary">
            <ArrowLeftIcon size={14} />
            <span>Back to Overview</span>
          </ConsoleLinkButton>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      <ConsoleSection title="Submit Support Request or Appeal">
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as typeof kind)}
              className="h-9 rounded-lg border border-kumo-fill bg-kumo-base px-3 text-xs text-kumo-default"
            >
              <option value="MODERATION_APPEAL">Appeal Farm Decision</option>
              <option value="LISTING_QUALITY">Listing / Photo Help</option>
              <option value="SAFETY_INCIDENT">Safety / Urgent Issue</option>
            </select>
            <select
              value={farmId}
              onChange={(e) => setFarmId(e.target.value)}
              className="h-9 rounded-lg border border-kumo-fill bg-kumo-base px-3 text-xs text-kumo-default"
            >
              <option value="">General Partner Question</option>
              {farms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as (typeof GOVERNANCE_PRIORITIES)[number])}
              className="h-9 rounded-lg border border-kumo-fill bg-kumo-base px-3 text-xs text-kumo-default"
            >
              {GOVERNANCE_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {formatTicketPriorityLabel(p)}
                </option>
              ))}
            </select>
          </div>
          <Input
            label="Subject"
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
          <InputArea
            label="Details"
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <Button type="submit" variant="primary" loading={busy} disabled={busy}>
            Send Support Request
          </Button>
        </form>
      </ConsoleSection>

      <ConsoleSection title={`Submitted Requests (${tickets.length})`}>
        {tickets.length === 0 ? (
          <p className="text-xs text-kumo-subtle">No support tickets submitted yet.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {tickets.map((ticket) => (
              <div
                key={ticket.id}
                className="rounded-lg border border-kumo-fill bg-kumo-elevated p-3 space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-kumo-strong">{ticket.subject}</span>
                  <Badge variant={ticket.status === 'RESOLVED' ? 'green' : 'orange'}>
                    {formatTicketStatusLabel(ticket.status)}
                  </Badge>
                </div>
                <p className="text-kumo-default">{ticket.description}</p>
                {ticket.resolutionNotes && (
                  <p className="text-emerald-800">TTPS Reply: {ticket.resolutionNotes}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </ConsoleSection>
    </div>
  );
}

export function PartnerSecurityView({ mode }: { mode: 'franchise' | 'partner' }) {
  return (
    <PartnerShell mode={mode}>
      {({ accessToken, actor }) => (
        <PartnerSecurityInner mode={mode} accessToken={accessToken} actor={actor} />
      )}
    </PartnerShell>
  );
}

function PartnerSecurityInner({
  mode,
  accessToken,
  actor,
}: {
  mode: 'franchise' | 'partner';
  accessToken: string | null;
  actor: { mfaEnabled?: boolean } | null;
}) {
  const router = useRouter();
  const baseHref = mode === 'franchise' ? '/franchise' : '/partner';
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaEnabled, setMfaEnabled] = useState(Boolean(actor?.mfaEnabled));
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    if (newPassword !== confirmPassword) {
      setErrorMsg('New passwords do not match.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest('/auth/change-password', {
        method: 'POST',
        accessToken,
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setStatusMsg('Password updated. Other active sessions have been signed out.');
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Could not change password');
    } finally {
      setBusy(false);
    }
  }

  async function handleLogoutAll() {
    if (!accessToken) return;
    setBusy(true);
    try {
      await portalApiRequest('/auth/logout-all', { method: 'POST', accessToken });
      clearPortalTokens();
      router.replace(`${baseHref}/login`);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to revoke sessions');
      setBusy(false);
    }
  }

  async function handleSetup2fa() {
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await portalApiRequest<{ secret: string; otpauthUrl: string }>(
        '/auth/mfa/setup',
        { method: 'POST', accessToken }
      );
      setMfaSetup(res);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to start 2FA setup');
    } finally {
      setBusy(false);
    }
  }

  async function handleEnable2fa(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await portalApiRequest('/auth/mfa/enable', {
        method: 'POST',
        accessToken,
        body: { code: mfaCode.trim() },
      });
      setMfaEnabled(true);
      setMfaSetup(null);
      setMfaCode('');
      setStatusMsg('Two-factor authentication is now enabled on your account.');
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Invalid 2FA verification code');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={mode === 'partner' ? 'Independent Brand' : 'TTPS Franchise'}
        title="Account Security"
        subtitle="Update your password, enable two-factor authentication, or sign out all devices."
        icon={<LockKeyIcon size={20} weight="duotone" />}
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      <ConsoleSection title="Change Password">
        <form onSubmit={handleChangePassword} className="space-y-3 max-w-md">
          <ConsolePasswordField
            label="Current Password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <ConsolePasswordField
            label="New Password"
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <ConsolePasswordField
            label="Confirm New Password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          <Button type="submit" variant="primary" loading={busy} disabled={busy}>
            Update Password
          </Button>
        </form>
      </ConsoleSection>

      <ConsoleSection title="Two-Factor Authentication (2FA)">
        {mfaEnabled ? (
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <ShieldCheckIcon size={16} weight="duotone" />
            <span>Authenticator 2FA is active on your account.</span>
          </div>
        ) : mfaSetup ? (
          <form onSubmit={handleEnable2fa} className="space-y-3 max-w-md text-xs">
            <p className="text-kumo-default">
              Add this setup key to your authenticator app:{' '}
              <code className="rounded bg-kumo-elevated px-1.5 py-0.5 font-mono">
                {mfaSetup.secret}
              </code>
            </p>
            <Input
              label="6-Digit Code"
              type="text"
              required
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value)}
            />
            <Button type="submit" variant="primary" loading={busy} disabled={busy}>
              Verify &amp; Enable 2FA
            </Button>
          </form>
        ) : (
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleSetup2fa()}>
            Set Up Authenticator 2FA
          </Button>
        )}
      </ConsoleSection>

      <ConsoleSection title="Active Sessions">
        <Button
          size="sm"
          variant="secondary-destructive"
          icon={<SignOutIcon size={14} />}
          disabled={busy}
          onClick={() => void handleLogoutAll()}
        >
          Sign Out of All Devices
        </Button>
      </ConsoleSection>
    </div>
  );
}
