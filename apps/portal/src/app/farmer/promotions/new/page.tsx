'use client';

import {
  ArrowLeftIcon,
  CheckCircleIcon,
  CoinsIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FarmerShell } from '../../../../components/FarmerShell';
import {
  ConsoleAlert,
  ConsoleLoading,
  ConsolePageHeader,
} from '../../../../components/KumoConsolePrimitives';
import { portalApiRequest } from '../../../../lib/portal-api';

interface FarmerFarmRow {
  id: string;
  name: string;
  nameTa: string | null;
  status: string;
  city: string | null;
  district: { id: string; nameEn: string; nameTa: string };
}

interface RateOverride {
  id: string;
  districtId: string;
  dailyTokenRate: number;
  isActive: boolean;
}

interface PromotionLevel {
  id: string;
  code: string;
  name: string;
  description: string | null;
  priority: number;
  dailyTokenRate: number;
  rateOverrides?: RateOverride[];
}

interface LiveDistrict {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  stateName: string;
}

interface PromotionConfig {
  enabled: boolean;
  maxSponsoredSlots: number;
  allowedDurations: number[];
  maxDurationDays: number;
  allowScheduledStart: boolean;
}

interface WalletSummary {
  availableBalance: number;
  reservedBalance: number;
}

function CreateCampaignInner({ accessToken }: { accessToken: string }) {
  const router = useRouter();
  const [farms, setFarms] = useState<FarmerFarmRow[]>([]);
  const [levels, setLevels] = useState<PromotionLevel[]>([]);
  const [districts, setDistricts] = useState<LiveDistrict[]>([]);
  const [config, setConfig] = useState<PromotionConfig | null>(null);
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedFarmId, setSelectedFarmId] = useState('');
  const [selectedLevelId, setSelectedLevelId] = useState('');
  const [selectedDistrictId, setSelectedDistrictId] = useState('');
  const [durationDays, setDurationDays] = useState(7);
  const [startMode, setStartMode] = useState<'NOW' | 'SCHEDULED'>('NOW');
  const [scheduledDate, setScheduledDate] = useState('');
  const [minimumStartDate] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const [confirmed, setConfirmed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [farmsRes, cfgRes, walletRes] = await Promise.all([
        portalApiRequest<FarmerFarmRow[]>('/farmer/farms', { accessToken }),
        portalApiRequest<{
          config: PromotionConfig;
          levels: PromotionLevel[];
          districts: LiveDistrict[];
        }>('/farmer/promotions/config', { accessToken }),
        portalApiRequest<WalletSummary>('/farmer/tokens/wallet', { accessToken }),
      ]);
      const published = (farmsRes ?? []).filter((f) => f.status === 'PUBLISHED');
      setFarms(published);
      setLevels(cfgRes.levels ?? []);
      setDistricts(cfgRes.districts ?? []);
      setConfig(cfgRes.config);
      setWallet(walletRes);

      if (published[0]) {
        setSelectedFarmId((prev) => prev || published[0]!.id);
        setSelectedDistrictId((prev) => prev || published[0]!.district.id);
      }
      if (cfgRes.levels?.[0]) {
        setSelectedLevelId((prev) => prev || cfgRes.levels[0]!.id);
      }
      const allowed = Array.isArray(cfgRes.config?.allowedDurations)
        ? cfgRes.config.allowedDurations
        : [1, 3, 7, 15, 30];
      if (!allowed.includes(7) && allowed[0]) setDurationDays(allowed[0]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load promotion setup');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    queueMicrotask(() => { void load(); });
  }, [load]);

  const selectedFarm = farms.find((f) => f.id === selectedFarmId) ?? null;
  const selectedLevel = levels.find((l) => l.id === selectedLevelId) ?? null;
  const selectedDistrict = districts.find((d) => d.id === selectedDistrictId) ?? null;

  const effectiveDailyRate = useMemo(() => {
    if (!selectedLevel) return 0;
    const override = selectedLevel.rateOverrides?.find(
      (o) => o.isActive && o.districtId === selectedDistrictId
    );
    return override ? override.dailyTokenRate : selectedLevel.dailyTokenRate;
  }, [selectedLevel, selectedDistrictId]);

  const allowedDurations = useMemo(() => {
    if (!config || !Array.isArray(config.allowedDurations) || config.allowedDurations.length === 0) {
      return [1, 3, 7, 15, 30];
    }
    return config.allowedDurations.filter((d) => d <= config.maxDurationDays);
  }, [config]);

  const totalCost = effectiveDailyRate * durationDays;
  const available = wallet?.availableBalance ?? 0;
  const balanceAfter = available - totalCost;
  const hasSufficientBalance = available >= totalCost;

  const startDateObj = useMemo(() => {
    if (startMode === 'SCHEDULED' && scheduledDate) {
      const parsed = new Date(`${scheduledDate}T09:00:00`);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
    return new Date();
  }, [startMode, scheduledDate]);

  const endDateObj = new Date(startDateObj.getTime() + durationDays * 24 * 60 * 60 * 1000);

  async function handleSubmit() {
    if (!selectedFarm || !selectedLevel || !selectedDistrict || !hasSufficientBalance || !confirmed) {
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const idempotencyKey = `cmp_${selectedFarm.id}_${selectedLevel.id}_${Date.now()}`;
      const res = await portalApiRequest<{ campaign: { id: string } }>(
        '/farmer/promotions/campaigns',
        {
          method: 'POST',
          accessToken,
          body: {
            farmId: selectedFarm.id,
            promotionLevelId: selectedLevel.id,
            targetDistrictId: selectedDistrict.id,
            durationDays,
            ...(startMode === 'SCHEDULED' && scheduledDate
              ? { startsAt: startDateObj.toISOString() }
              : {}),
            idempotencyKey,
          },
        }
      );
      router.push(`/farmer/promotions/${res.campaign.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create campaign');
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6 pb-16">
      <Link
        href="/farmer/promotions"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 hover:text-neutral-900"
      >
        <ArrowLeftIcon size={14} />
        Back to Farm Promotions
      </Link>

      <ConsolePageHeader
        title="Create Promotion Campaign"
        subtitle="Voluntarily boost an Admin-approved farm in a target district using non-expiring tokens. Zero auction bidding or per-click fees."
        actions={
          <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900">
            <CoinsIcon size={15} weight="duotone" />
            Available: {available.toLocaleString('en-IN')} tokens
          </div>
        }
      />

      {error ? <ConsoleAlert variant="error" description={error} /> : null}

      {loading ? (
        <ConsoleLoading label="Loading campaign wizard..." />
      ) : config && !config.enabled ? (
        <ConsoleAlert
          variant="alert"
          description="New farm promotions are temporarily paused by Admin. Existing active campaigns continue normally."
        />
      ) : farms.length === 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          <p className="font-semibold">No Admin-approved published farms available</p>
          <p className="mt-1 text-xs">
            Only farms that are Admin-approved and published in a LIVE district can be promoted.
          </p>
          <Link
            href="/farmer"
            className="mt-3 inline-block rounded-lg bg-[#1F4E3D] px-3.5 py-2 text-xs font-semibold text-white"
          >
            Go to My Farms
          </Link>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            {/* Step 1: Farm */}
            <section className="rounded-xl border border-neutral-200 bg-white p-5">
              <h2 className="text-sm font-bold text-neutral-900">1. Select Published Farm</h2>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {farms.map((farm) => {
                  const active = farm.id === selectedFarmId;
                  return (
                    <button
                      key={farm.id}
                      type="button"
                      onClick={() => {
                        setSelectedFarmId(farm.id);
                        setSelectedDistrictId(farm.district.id);
                      }}
                      className={`rounded-xl border p-3.5 text-left transition ${
                        active
                          ? 'border-[#1F4E3D] bg-emerald-50/70 ring-1 ring-[#1F4E3D]'
                          : 'border-neutral-200 hover:border-neutral-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-neutral-900">{farm.name}</span>
                        {active ? (
                          <CheckCircleIcon size={16} weight="fill" className="text-[#1F4E3D]" />
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs text-neutral-600">
                        {farm.city ? `${farm.city}, ` : ''}
                        {farm.district.nameEn}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Step 2: Promotion Level */}
            <section className="rounded-xl border border-neutral-200 bg-white p-5">
              <h2 className="text-sm font-bold text-neutral-900">2. Select Promotion Level</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {levels.map((level) => {
                  const active = level.id === selectedLevelId;
                  const ovr = level.rateOverrides?.find(
                    (o) => o.isActive && o.districtId === selectedDistrictId
                  );
                  const rate = ovr ? ovr.dailyTokenRate : level.dailyTokenRate;
                  return (
                    <button
                      key={level.id}
                      type="button"
                      onClick={() => setSelectedLevelId(level.id)}
                      className={`rounded-xl border p-3.5 text-left transition ${
                        active
                          ? 'border-[#1F4E3D] bg-emerald-50/70 ring-1 ring-[#1F4E3D]'
                          : 'border-neutral-200 hover:border-neutral-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase text-emerald-800">
                          Priority {level.priority}
                        </span>
                        {ovr ? (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                            District Rate
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1 text-sm font-bold text-neutral-900">{level.name}</div>
                      {level.description ? (
                        <p className="mt-1 text-[11px] text-neutral-600">{level.description}</p>
                      ) : null}
                      <div className="mt-3 text-base font-bold text-[#1F4E3D]">
                        {rate} <span className="text-xs font-normal text-neutral-600">tokens/day</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Step 3: Target District */}
            <section className="rounded-xl border border-neutral-200 bg-white p-5">
              <h2 className="text-sm font-bold text-neutral-900">3. Select Target District</h2>
              <p className="text-xs text-neutral-500">
                Sponsored placement matches customers searching this district. District targeting only (no radius targeting).
              </p>
              <select
                value={selectedDistrictId}
                onChange={(e) => setSelectedDistrictId(e.target.value)}
                className="mt-3 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm sm:max-w-sm"
              >
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nameEn} ({d.stateName})
                  </option>
                ))}
              </select>
            </section>

            {/* Step 4: Duration & Start */}
            <section className="rounded-xl border border-neutral-200 bg-white p-5">
              <h2 className="text-sm font-bold text-neutral-900">4. Choose Duration &amp; Start</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {allowedDurations.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDurationDays(d)}
                    className={`rounded-lg border px-4 py-2 text-sm font-semibold transition ${
                      durationDays === d
                        ? 'border-[#1F4E3D] bg-[#1F4E3D] text-white'
                        : 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50'
                    }`}
                  >
                    {d} day{d === 1 ? '' : 's'}
                  </button>
                ))}
              </div>

              {config?.allowScheduledStart ? (
                <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-neutral-100 pt-4 text-xs">
                  <label className="inline-flex items-center gap-1.5 font-medium text-neutral-800">
                    <input
                      type="radio"
                      checked={startMode === 'NOW'}
                      onChange={() => setStartMode('NOW')}
                    />
                    Start immediately (Day 1 settles now)
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-medium text-neutral-800">
                    <input
                      type="radio"
                      checked={startMode === 'SCHEDULED'}
                      onChange={() => setStartMode('SCHEDULED')}
                    />
                    Schedule future date
                  </label>
                  {startMode === 'SCHEDULED' ? (
                    <input
                      type="date"
                      value={scheduledDate}
                      min={minimumStartDate}
                      onChange={(e) => setScheduledDate(e.target.value)}
                      className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs"
                    />
                  ) : null}
                </div>
              ) : null}
            </section>
          </div>

          {/* Step 5 & 6: Summary & Confirm */}
          <aside className="lg:col-span-1">
            <div className="sticky top-6 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-neutral-900">5. Cost Summary</h2>
              <div className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-500">Farm</span>
                  <span className="text-right font-medium text-neutral-900">
                    {selectedFarm?.name ?? '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-500">Level</span>
                  <span className="font-medium text-neutral-900">
                    {selectedLevel?.name ?? '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-500">District</span>
                  <span className="font-medium text-neutral-900">
                    {selectedDistrict?.nameEn ?? '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-500">Window</span>
                  <span className="text-right text-xs text-neutral-700">
                    {startDateObj.toLocaleDateString('en-IN')} →{' '}
                    {endDateObj.toLocaleDateString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-500">Rate × Duration</span>
                  <span className="font-medium text-neutral-900">
                    {effectiveDailyRate} × {durationDays}d
                  </span>
                </div>

                <div className="border-t border-neutral-200 pt-2.5">
                  <div className="flex justify-between text-base font-bold text-[#1F4E3D]">
                    <span>Total Reserved</span>
                    <span>{totalCost.toLocaleString('en-IN')} tokens</span>
                  </div>
                  <div className="mt-1.5 flex justify-between text-xs text-neutral-600">
                    <span>Current Available</span>
                    <span>{available.toLocaleString('en-IN')} tokens</span>
                  </div>
                  <div
                    className={`mt-1 flex justify-between text-xs font-semibold ${
                      hasSufficientBalance ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    <span>Balance After</span>
                    <span>{balanceAfter.toLocaleString('en-IN')} tokens</span>
                  </div>
                </div>
              </div>

              {!hasSufficientBalance ? (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                  <div className="flex items-start gap-1.5 font-semibold">
                    <WarningCircleIcon size={16} className="shrink-0" />
                    Insufficient token balance
                  </div>
                  <p className="mt-1">
                    You need {(totalCost - available).toLocaleString('en-IN')} more tokens to launch this campaign.
                  </p>
                  <Link
                    href="/farmer/tokens"
                    className="mt-2 inline-block rounded-lg bg-[#1F4E3D] px-3 py-1.5 font-semibold text-white"
                  >
                    Buy Tokens
                  </Link>
                </div>
              ) : (
                <>
                  <label className="mt-4 flex items-start gap-2 rounded-lg bg-neutral-50 p-3 text-xs text-neutral-700">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      I confirm reserving <strong>{totalCost} tokens</strong>. Unused future periods can be refunded anytime by cancelling.
                    </span>
                  </label>

                  <button
                    type="button"
                    disabled={submitting || !confirmed}
                    onClick={() => void handleSubmit()}
                    className="mt-4 w-full rounded-xl bg-[#1F4E3D] py-2.5 text-sm font-semibold text-white hover:bg-[#173B2E] disabled:opacity-50"
                  >
                    {submitting
                      ? 'Reserving & Launching...'
                      : startMode === 'SCHEDULED'
                        ? 'Schedule Campaign'
                        : 'Confirm & Launch Campaign'}
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export default function NewFarmerCampaignPage() {
  return (
    <FarmerShell>
      {({ accessToken }) => (accessToken ? <CreateCampaignInner accessToken={accessToken} /> : null)}
    </FarmerShell>
  );
}
