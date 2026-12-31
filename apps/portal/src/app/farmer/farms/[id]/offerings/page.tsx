'use client';

import { Button, LayerCard } from '@cloudflare/kumo';
import {
  FarmStatus,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
  replaceFarmActivitiesSchema,
  replaceFarmFacilitiesSchema,
  replaceFarmFoodItemsSchema,
} from '@ttps/shared';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ActivityImageUploader } from '../../../../../components/ActivityImageUploader';
import { FarmerFarmHeader, FarmerFarmHeaderData } from '../../../../../components/FarmerFarmHeader';
import { FarmerShell } from '../../../../../components/FarmerShell';
import {
  ConsoleAlert,
  ConsoleLoading,
} from '../../../../../components/KumoConsolePrimitives';
import { ApiErrorPayload, portalApiRequest } from '../../../../../lib/portal-api';

interface CataloguePresetOption {
  id: string;
  category: 'FARM_CATEGORY' | 'ACTIVITY_TAG' | 'FACILITY_PRESET';
  code: string;
  labelEn: string;
  labelTa: string | null;
  imageUrl?: string | null;
}

interface BilingualItemRow {
  nameEn: string;
  nameTa: string;
  descriptionEn: string;
  imageUrl?: string | null;
}

interface FoodItemRow extends BilingualItemRow {
  mealType: string;
}

interface FarmOfferingsResponse extends FarmerFarmHeaderData {
  status: FarmStatus;
  activities: Array<{ nameEn: string; nameTa: string | null; descriptionEn: string | null; imageUrl?: string | null }>;
  facilities: Array<{ nameEn: string; nameTa: string | null; descriptionEn: string | null }>;
  foodItems: Array<{
    nameEn: string;
    nameTa: string | null;
    descriptionEn: string | null;
    mealType: string | null;
  }>;
}

function FarmOfferingsInner({
  locale,
  accessToken,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
}) {
  const t = getTranslations(locale);
  const { id: farmId } = useParams<{ id: string }>();

  const [farm, setFarm] = useState<FarmOfferingsResponse | null>(null);
  const [presets, setPresets] = useState<CataloguePresetOption[]>([]);
  const [activities, setActivities] = useState<BilingualItemRow[]>([]);
  const [facilities, setFacilities] = useState<BilingualItemRow[]>([]);
  const [foodItems, setFoodItems] = useState<FoodItemRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !farmId) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return Promise.all([
          portalApiRequest<FarmOfferingsResponse>(`/farmer/farms/${farmId}`, { accessToken }),
          portalApiRequest<CataloguePresetOption[]>('/public/catalogues', {}).catch(() => []),
        ]);
      })
      .then(([res, catalogueRows]) => {
        if (!active) return;
        setFarm(res);
        setPresets(catalogueRows);
        setActivities(
          res.activities.map((a) => ({
            nameEn: a.nameEn,
            nameTa: a.nameTa ?? '',
            descriptionEn: a.descriptionEn ?? '',
            imageUrl: a.imageUrl ?? null,
          }))
        );
        setFacilities(
          res.facilities.map((f) => ({
            nameEn: f.nameEn,
            nameTa: f.nameTa ?? '',
            descriptionEn: f.descriptionEn ?? '',
          }))
        );
        setFoodItems(
          res.foodItems.map((m) => ({
            nameEn: m.nameEn,
            nameTa: m.nameTa ?? '',
            descriptionEn: m.descriptionEn ?? '',
            mealType: m.mealType ?? '',
          }))
        );
      })
      .catch((err: ApiErrorPayload) => {
        if (active) setErrorMsg(err.message || t.farmerPortal.messages.unexpectedError);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, farmId, t.farmerPortal.messages.unexpectedError]);

  async function saveChildList(kind: 'activities' | 'facilities' | 'food-items') {
    if (!accessToken || !farmId) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const rawItems =
      kind === 'activities' ? activities : kind === 'facilities' ? facilities : foodItems;
    const cleaned = rawItems
      .map((item) => ({
        nameEn: item.nameEn.trim() || undefined,
        nameTa: item.nameTa.trim() || undefined,
        descriptionEn: item.descriptionEn.trim() || null,
        ...(kind === 'activities' ? { imageUrl: item.imageUrl ?? null } : {}),
        ...('mealType' in item && typeof item.mealType === 'string'
          ? { mealType: item.mealType.trim() || null }
          : {}),
      }))
      .filter((item) => item.nameEn || item.nameTa);

    const schema =
      kind === 'activities'
        ? replaceFarmActivitiesSchema
        : kind === 'facilities'
          ? replaceFarmFacilitiesSchema
          : replaceFarmFoodItemsSchema;

    const parsed = schema.safeParse({ items: cleaned });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? t.farmerPortal.messages.unexpectedError);
      return;
    }

    setSaving(true);
    try {
      await portalApiRequest(`/farmer/farms/${farmId}/${kind}`, {
        method: 'PUT',
        accessToken,
        body: parsed.data,
      });
      setStatusMsg(
        kind === 'activities'
          ? t.farmerPortal.farms.messages.activitiesSaved
          : kind === 'facilities'
            ? t.farmerPortal.farms.messages.facilitiesSaved
            : t.farmerPortal.farms.messages.foodSaved
      );
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || t.farmerPortal.messages.unexpectedError);
    } finally {
      setSaving(false);
    }
  }

  if (!accessToken) return <ConsoleLoading label={t.common.loading} />;

  const readOnly =
    Boolean(farm) &&
    farm!.status !== 'DRAFT' &&
    farm!.status !== 'CORRECTION_REQUESTED' &&
    farm!.status !== 'PUBLISHED';

  return (
    <div className="space-y-5">
      <FarmerFarmHeader
        farmId={farmId}
        locale={locale}
        accessToken={accessToken}
        activeTab="offerings"
        initialFarm={farm}
      />

      {loading && <ConsoleLoading label={t.common.loading} />}
      {readOnly && (
        <ConsoleAlert variant="alert" description={t.farmerPortal.farms.messages.readOnlyStatus} />
      )}
      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      {(
        [
          [
            'activities',
            t.farmerPortal.farms.sections.activities,
            activities,
            setActivities,
            t.farmerPortal.farms.actions.saveActivities,
            'ACTIVITY_TAG',
          ],
          [
            'facilities',
            t.farmerPortal.farms.sections.facilities,
            facilities,
            setFacilities,
            t.farmerPortal.farms.actions.saveFacilities,
            'FACILITY_PRESET',
          ],
        ] as const
      ).map(([kind, title, rows, setRows, saveLabel, presetCategory]) => {
        const quickPresets = presets.filter((p) => p.category === presetCategory);
        return (
          <LayerCard key={kind}>
            <LayerCard.Secondary className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-kumo-strong">{title}</span>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={readOnly}
                onClick={() => setRows([...rows, { nameEn: '', nameTa: '', descriptionEn: '' }])}
              >
                + {t.farmerPortal.farms.actions.addItem}
              </Button>
            </LayerCard.Secondary>
            <LayerCard.Primary className="space-y-3">
              {quickPresets.length > 0 && !readOnly && (
                <div className="space-y-1.5 rounded-lg border border-kumo-fill bg-kumo-elevated p-3">
                  <div className="text-xs font-medium text-kumo-subtle">
                    Quick Pick (tap to add common options):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {quickPresets.map((preset) => {
                      const alreadyAdded = rows.some(
                        (r) => r.nameEn.trim().toLowerCase() === preset.labelEn.trim().toLowerCase()
                      );
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={alreadyAdded}
                          onClick={() =>
                            setRows([
                              ...rows,
                              {
                                nameEn: preset.labelEn,
                                nameTa: preset.labelTa ?? '',
                                descriptionEn: '',
                                ...(kind === 'activities' && preset.imageUrl
                                  ? { imageUrl: preset.imageUrl }
                                  : {}),
                              },
                            ])
                          }
                          className={
                            alreadyAdded
                              ? 'rounded-full border border-kumo-fill bg-kumo-base px-2.5 py-1 text-xs text-kumo-subtle opacity-60'
                              : 'rounded-full border border-emerald-300 bg-kumo-base px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-50'
                          }
                        >
                          {alreadyAdded ? 'Added: ' : '+ '}
                          {pickBilingualText({ en: preset.labelEn, ta: preset.labelTa }, locale)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {rows.map((row, idx) => (
                <div key={idx} className="space-y-2 rounded-lg border border-kumo-fill/70 p-2.5">
                  <div className="grid items-center gap-2 sm:grid-cols-4">
                    <input
                      type="text"
                      placeholder={t.farmerPortal.farms.fields.itemNameEn}
                      value={row.nameEn}
                      disabled={readOnly}
                      onChange={(e) =>
                        setRows(rows.map((r, i) => (i === idx ? { ...r, nameEn: e.target.value } : r)))
                      }
                      className="rounded-lg border border-kumo-fill bg-kumo-base px-3 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      placeholder={t.farmerPortal.farms.fields.itemNameTa}
                      value={row.nameTa}
                      disabled={readOnly}
                      onChange={(e) =>
                        setRows(rows.map((r, i) => (i === idx ? { ...r, nameTa: e.target.value } : r)))
                      }
                      className="rounded-lg border border-kumo-fill bg-kumo-base px-3 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      placeholder={t.farmerPortal.farms.fields.itemDescEn}
                      value={row.descriptionEn}
                      disabled={readOnly}
                      onChange={(e) =>
                        setRows(
                          rows.map((r, i) => (i === idx ? { ...r, descriptionEn: e.target.value } : r))
                        )
                      }
                      className="rounded-lg border border-kumo-fill bg-kumo-base px-3 py-1.5 text-sm"
                    />
                    <Button
                      type="button"
                      size="xs"
                      variant="destructive"
                      disabled={readOnly}
                      onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                    >
                      {t.farmerPortal.farms.actions.removeItem}
                    </Button>
                  </div>
                  {kind === 'activities' ? (
                    <div className="pt-1">
                      <ActivityImageUploader
                        value={row.imageUrl}
                        onChange={(nextUrl) =>
                          setRows(rows.map((r, i) => (i === idx ? { ...r, imageUrl: nextUrl } : r)))
                        }
                        uploadPath={`/farmer/farms/${farmId}/activities/image`}
                        accessToken={accessToken}
                        disabled={readOnly}
                        compact
                      />
                    </div>
                  ) : null}
                </div>
              ))}

              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  disabled={saving || readOnly}
                  onClick={() => void saveChildList(kind)}
                >
                  {saveLabel}
                </Button>
              </div>
            </LayerCard.Primary>
          </LayerCard>
        );
      })}

      <LayerCard>
        <LayerCard.Secondary className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-kumo-strong">
            {t.farmerPortal.farms.sections.foodMenu}
          </span>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={readOnly}
            onClick={() =>
              setFoodItems([...foodItems, { nameEn: '', nameTa: '', descriptionEn: '', mealType: '' }])
            }
          >
            + {t.farmerPortal.farms.actions.addItem}
          </Button>
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-3">
          {foodItems.map((row, idx) => (
            <div key={idx} className="grid items-center gap-2 sm:grid-cols-5">
              <input
                type="text"
                placeholder={t.farmerPortal.farms.fields.itemNameEn}
                value={row.nameEn}
                disabled={readOnly}
                onChange={(e) =>
                  setFoodItems(
                    foodItems.map((r, i) => (i === idx ? { ...r, nameEn: e.target.value } : r))
                  )
                }
                className="rounded-lg border border-kumo-fill bg-kumo-base px-3 py-1.5 text-sm"
              />
              <input
                type="text"
                placeholder={t.farmerPortal.farms.fields.itemNameTa}
                value={row.nameTa}
                disabled={readOnly}
                onChange={(e) =>
                  setFoodItems(
                    foodItems.map((r, i) => (i === idx ? { ...r, nameTa: e.target.value } : r))
                  )
                }
                className="rounded-lg border border-kumo-fill bg-kumo-base px-3 py-1.5 text-sm"
              />
              <input
                type="text"
                placeholder={t.farmerPortal.farms.fields.mealType}
                value={row.mealType}
                disabled={readOnly}
                onChange={(e) =>
                  setFoodItems(
                    foodItems.map((r, i) => (i === idx ? { ...r, mealType: e.target.value } : r))
                  )
                }
                className="rounded-lg border border-kumo-fill bg-kumo-base px-3 py-1.5 text-sm"
              />
              <input
                type="text"
                placeholder={t.farmerPortal.farms.fields.itemDescEn}
                value={row.descriptionEn}
                disabled={readOnly}
                onChange={(e) =>
                  setFoodItems(
                    foodItems.map((r, i) => (i === idx ? { ...r, descriptionEn: e.target.value } : r))
                  )
                }
                className="rounded-lg border border-kumo-fill bg-kumo-base px-3 py-1.5 text-sm"
              />
              <Button
                type="button"
                size="xs"
                variant="destructive"
                disabled={readOnly}
                onClick={() => setFoodItems(foodItems.filter((_, i) => i !== idx))}
              >
                {t.farmerPortal.farms.actions.removeItem}
              </Button>
            </div>
          ))}
          <div className="flex justify-end pt-1">
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={saving || readOnly}
              onClick={() => void saveChildList('food-items')}
            >
              {t.farmerPortal.farms.actions.saveFoodMenu}
            </Button>
          </div>
        </LayerCard.Primary>
      </LayerCard>
    </div>
  );
}

export default function FarmerFarmOfferingsPage() {
  return (
    <FarmerShell>
      {({ locale, accessToken }) => (
        <FarmOfferingsInner locale={locale} accessToken={accessToken} />
      )}
    </FarmerShell>
  );
}
