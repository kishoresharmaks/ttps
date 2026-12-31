'use client';

import { FloppyDiskIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { useCallback, useEffect, useState } from 'react';
import {
  ConsoleAlert,
  ConsoleLoading,
  ConsolePageHeader,
} from '../../../../components/KumoConsolePrimitives';
import { OpsShell } from '../../../../components/OpsShell';
import { portalApiRequest } from '../../../../lib/portal-api';

interface PromotionConfig {
  enabled: boolean;
  maxSponsoredSlots: number;
  allowedDurations: number[];
  maxDurationDays: number;
  minQualityScore: number;
  allowScheduledStart: boolean;
  organicWeights: {
    locationRelevance: number;
    searchCategoryRelevance: number;
    profileQuality: number;
    ratingsReviews: number;
    availabilityFreshness: number;
  };
}

interface RateOverride {
  id: string;
  districtId: string;
  dailyTokenRate: number;
  district?: { nameEn: string };
}

interface PromotionLevel {
  id: string;
  code: string;
  name: string;
  description: string | null;
  priority: number;
  dailyTokenRate: number;
  isActive: boolean;
  displayOrder: number;
  rateOverrides?: RateOverride[];
}

interface DistrictRow {
  id: string;
  nameEn: string;
  state: string;
}

function AdminSettingsInner({ accessToken }: { accessToken: string }) {
  const [config, setConfig] = useState<PromotionConfig | null>(null);
  const [levels, setLevels] = useState<PromotionLevel[]>([]);
  const [districts, setDistricts] = useState<DistrictRow[]>([]);
  const [durationsText, setDurationsText] = useState('1, 3, 7, 15, 30');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Override form
  const [ovrLevelId, setOvrLevelId] = useState('');
  const [ovrDistrictId, setOvrDistrictId] = useState('');
  const [ovrRate, setOvrRate] = useState(25);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cfg, lvls, dists] = await Promise.all([
        portalApiRequest<PromotionConfig>('/admin/monetization/config', { accessToken }),
        portalApiRequest<PromotionLevel[]>('/admin/monetization/promotion-levels', { accessToken }),
        portalApiRequest<DistrictRow[]>('/districts', { accessToken }),
      ]);
      setConfig(cfg);
      setDurationsText(
        Array.isArray(cfg.allowedDurations) ? cfg.allowedDurations.join(', ') : '1, 3, 7, 15, 30'
      );
      setLevels(lvls ?? []);
      setDistricts((dists ?? []).filter((d) => d.state === 'LIVE'));
      if (lvls?.[0]) setOvrLevelId((prev) => prev || lvls[0]!.id);
      const firstLive = (dists ?? []).find((d) => d.state === 'LIVE');
      if (firstLive) setOvrDistrictId((prev) => prev || firstLive.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load promotion settings');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    queueMicrotask(() => { void load(); });
  }, [load]);

  async function saveConfig() {
    if (!config) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const parsedDurations = durationsText
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0 && n <= 90);
      await portalApiRequest('/admin/monetization/config', {
        method: 'PATCH',
        accessToken,
        body: {
          enabled: config.enabled,
          maxSponsoredSlots: Math.min(Math.max(Number(config.maxSponsoredSlots), 0), 2),
          allowedDurations: parsedDurations.length > 0 ? parsedDurations : [1, 3, 7, 15, 30],
          maxDurationDays: Number(config.maxDurationDays),
          minQualityScore: Number(config.minQualityScore),
          allowScheduledStart: config.allowScheduledStart,
          organicWeights: config.organicWeights,
        },
      });
      setSuccess('Global promotion config and organic ranking weights saved.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save config');
    } finally {
      setBusy(false);
    }
  }

  async function saveLevel(level: PromotionLevel) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await portalApiRequest(`/admin/monetization/promotion-levels/${level.id}`, {
        method: 'PATCH',
        accessToken,
        body: {
          name: level.name,
          description: level.description ?? undefined,
          priority: Number(level.priority),
          dailyTokenRate: Number(level.dailyTokenRate),
          isActive: level.isActive,
        },
      });
      setSuccess(`Updated ${level.name}. Existing campaigns keep their snapshotted rate.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update level');
    } finally {
      setBusy(false);
    }
  }

  async function addOverride(e: React.FormEvent) {
    e.preventDefault();
    if (!ovrLevelId || !ovrDistrictId) return;
    setBusy(true);
    setError(null);
    try {
      await portalApiRequest('/admin/monetization/rate-overrides', {
        method: 'POST',
        accessToken,
        body: {
          promotionLevelId: ovrLevelId,
          districtId: ovrDistrictId,
          dailyTokenRate: Number(ovrRate),
          isActive: true,
        },
      });
      setSuccess('District-specific rate override added.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add override');
    } finally {
      setBusy(false);
    }
  }

  async function deleteOverride(id: string) {
    setBusy(true);
    setError(null);
    try {
      await portalApiRequest(`/admin/monetization/rate-overrides/${id}`, {
        method: 'DELETE',
        accessToken,
      });
      setSuccess('Rate override removed.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete override');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 pb-12">
      <ConsolePageHeader
        title="Promotion Settings"
        subtitle="Configure promotion levels, fixed daily token rates, district overrides, and organic ranking weights. Rate changes never alter running campaigns."
      />

      {error ? <ConsoleAlert variant="error" description={error} /> : null}
      {success ? <ConsoleAlert variant="success" description={success} /> : null}

      {loading || !config ? (
        <ConsoleLoading label="Loading settings..." />
      ) : (
        <>
          {/* Global Config */}
          <section className="space-y-4 rounded-xl border border-neutral-200 bg-white p-5">
            <h2 className="text-base font-bold text-neutral-900">Global Rules &amp; Organic Weights</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={config.enabled}
                  onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                />
                Promotions Enabled
              </label>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={config.allowScheduledStart}
                  onChange={(e) => setConfig({ ...config, allowScheduledStart: e.target.checked })}
                />
                Allow Scheduled Future Start
              </label>
              <label className="block text-xs font-medium text-neutral-700">
                Max Sponsored Slots (hard cap: 2)
                <input
                  type="number"
                  min={0}
                  max={2}
                  value={config.maxSponsoredSlots}
                  onChange={(e) =>
                    setConfig({ ...config, maxSponsoredSlots: Math.min(2, Number(e.target.value)) })
                  }
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-neutral-700">
                Max Campaign Duration (days)
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={config.maxDurationDays}
                  onChange={(e) => setConfig({ ...config, maxDurationDays: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
                />
              </label>
            </div>

            <label className="block text-xs font-medium text-neutral-700 sm:max-w-sm">
              Allowed Durations (comma-separated days)
              <input
                value={durationsText}
                onChange={(e) => setDurationsText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
              />
            </label>

            <div className="border-t border-neutral-100 pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-neutral-500">
                Organic Ranking Signal Weights (wallet-independent)
              </h3>
              <div className="mt-2 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {(
                  [
                    ['locationRelevance', 'Location'],
                    ['searchCategoryRelevance', 'Search / Category'],
                    ['profileQuality', 'Profile Quality'],
                    ['ratingsReviews', 'Ratings & Reviews'],
                    ['availabilityFreshness', 'Freshness'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="block text-xs font-medium text-neutral-700">
                    {label}
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={config.organicWeights[key]}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          organicWeights: {
                            ...config.organicWeights,
                            [key]: Number(e.target.value),
                          },
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-neutral-300 px-2.5 py-1.5 text-sm"
                    />
                  </label>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void saveConfig()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1F4E3D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#173B2E]"
            >
              <FloppyDiskIcon size={15} />
              Save Global Settings
            </button>
          </section>

          {/* Promotion Levels */}
          <section className="space-y-3 rounded-xl border border-neutral-200 bg-white p-5">
            <h2 className="text-base font-bold text-neutral-900">Promotion Levels</h2>
            <div className="space-y-3">
              {levels.map((lvl) => (
                <div
                  key={lvl.id}
                  className="grid gap-3 rounded-xl border border-neutral-200 bg-neutral-50/50 p-4 sm:grid-cols-12 sm:items-end"
                >
                  <label className="sm:col-span-3 text-xs font-medium">
                    Name ({lvl.code})
                    <input
                      value={lvl.name}
                      onChange={(e) =>
                        setLevels((prev) =>
                          prev.map((x) => (x.id === lvl.id ? { ...x, name: e.target.value } : x))
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </label>
                  <label className="sm:col-span-2 text-xs font-medium">
                    Priority
                    <input
                      type="number"
                      value={lvl.priority}
                      onChange={(e) =>
                        setLevels((prev) =>
                          prev.map((x) =>
                            x.id === lvl.id ? { ...x, priority: Number(e.target.value) } : x
                          )
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </label>
                  <label className="sm:col-span-2 text-xs font-medium">
                    Tokens / Day
                    <input
                      type="number"
                      min={1}
                      value={lvl.dailyTokenRate}
                      onChange={(e) =>
                        setLevels((prev) =>
                          prev.map((x) =>
                            x.id === lvl.id ? { ...x, dailyTokenRate: Number(e.target.value) } : x
                          )
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </label>
                  <label className="sm:col-span-2 flex items-center gap-1.5 pb-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={lvl.isActive}
                      onChange={(e) =>
                        setLevels((prev) =>
                          prev.map((x) => (x.id === lvl.id ? { ...x, isActive: e.target.checked } : x))
                        )
                      }
                    />
                    Active
                  </label>
                  <div className="sm:col-span-3 flex justify-end">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveLevel(lvl)}
                      className="rounded-lg bg-[#1F4E3D] px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      Save Level
                    </button>
                  </div>

                  {lvl.rateOverrides && lvl.rateOverrides.length > 0 ? (
                    <div className="sm:col-span-12 flex flex-wrap gap-2 border-t border-neutral-200 pt-2">
                      {lvl.rateOverrides.map((o) => (
                        <span
                          key={o.id}
                          className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900"
                        >
                          {o.district?.nameEn ?? o.districtId}: {o.dailyTokenRate} tokens/day
                          <button
                            type="button"
                            onClick={() => void deleteOverride(o.id)}
                            className="text-red-600 hover:text-red-800"
                            aria-label="Remove override"
                          >
                            <TrashIcon size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </section>

          {/* District Rate Overrides */}
          <form
            onSubmit={addOverride}
            className="flex flex-wrap items-end gap-3 rounded-xl border border-neutral-200 bg-white p-5"
          >
            <div className="w-full text-sm font-bold text-neutral-900">
              Add District-Specific Daily Rate Override
            </div>
            <label className="text-xs font-medium">
              Promotion Level
              <select
                value={ovrLevelId}
                onChange={(e) => setOvrLevelId(e.target.value)}
                className="mt-1 block rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
              >
                {levels.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium">
              LIVE District
              <select
                value={ovrDistrictId}
                onChange={(e) => setOvrDistrictId(e.target.value)}
                className="mt-1 block rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
              >
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nameEn}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium">
              Daily Token Rate
              <input
                type="number"
                min={1}
                required
                value={ovrRate}
                onChange={(e) => setOvrRate(Number(e.target.value))}
                className="mt-1 block w-28 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-lg bg-[#1F4E3D] px-3.5 py-2 text-xs font-semibold text-white"
            >
              <PlusIcon size={14} />
              Add Override
            </button>
          </form>
        </>
      )}
    </div>
  );
}

export default function AdminMonetizationSettingsPage() {
  return (
    <OpsShell mode="admin">
      {({ accessToken }) => (accessToken ? <AdminSettingsInner accessToken={accessToken} /> : null)}
    </OpsShell>
  );
}
