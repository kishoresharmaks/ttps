'use client';

import {
  FarmStatus,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
  updateFarmDetailsSchema,
} from '@ttps/shared';
import { Button } from '@cloudflare/kumo';
import { ArrowLeftIcon } from '@phosphor-icons/react';
import { useParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import { FarmerFarmHeader } from '../../../../components/FarmerFarmHeader';
import {
  FarmCoordinatesInputs,
  parseOptionalCoord,
} from '../../../../components/FarmCoordinatesInputs';
import {
  FarmerRevisionItem,
  FarmerRevisionRequestsPanel,
} from '../../../../components/FarmerRevisionRequestsPanel';
import { FarmerShell } from '../../../../components/FarmerShell';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
} from '../../../../components/KumoConsolePrimitives';
import { ApiErrorPayload, portalApiRequest } from '../../../../lib/portal-api';

interface CataloguePresetOption {
  id: string;
  category: 'FARM_CATEGORY' | 'ACTIVITY_TAG' | 'FACILITY_PRESET';
  code: string;
  labelEn: string;
  labelTa: string | null;
}

interface FarmStatusHistory {
  status: FarmStatus;
  canFarmerResume: boolean;
}

interface FarmDetailResponse {
  id: string;
  farmerUserId: string;
  status: FarmStatus;
  categoryCode?: string | null;
  name: string;
  nameTa: string | null;
  story: string | null;
  storyTa: string | null;
  description: string | null;
  descriptionTa: string | null;
  ownerRelationship: string | null;
  address: string | null;
  villageArea: string | null;
  city: string | null;
  taluk: string | null;
  pincode: string | null;
  latitude: string | number | null;
  longitude: string | number | null;
  areaAcres: string | number | null;
  hasWell: boolean | null;
  hasPumpSet: boolean | null;
  hasFencing: boolean | null;
  carAccess: boolean | null;
  vanAccess: boolean | null;
  busAccess: boolean | null;
  groupVisitSuitable: boolean | null;
  hasDining: boolean | null;
  hasFarmStay: boolean | null;
  farmStaySummary: string | null;
  parkingInfo: string | null;
  vehicleCapacity: number | null;
  diningAreaInfo: string | null;
  bathroomCount: number | null;
  toiletCount: number | null;
  restingRoomCount: number | null;
  roadAccessInfo: string | null;
  suggestedCapacity: number | null;
  approvedCapacity: number | null;
  publicContactPhone: string | null;
  publicContactWhatsapp: string | null;
  publicContactConsent: boolean;
  district: { id: string; nameEn: string; nameTa: string };
  revisions?: FarmerRevisionItem[];
}

function toOptionalNum(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

function FarmDetailEditor({
  locale,
  accessToken,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
}) {
  const t = getTranslations(locale);
  const params = useParams<{ id: string }>();
  const farmId = params.id;

  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [farm, setFarm] = useState<FarmDetailResponse | null>(null);
  const [statusHistory, setStatusHistory] = useState<FarmStatusHistory | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const [categoryCode, setCategoryCode] = useState('');
  const [name, setName] = useState('');
  const [nameTa, setNameTa] = useState('');
  const [ownerRelationship, setOwnerRelationship] = useState('');
  const [story, setStory] = useState('');
  const [storyTa, setStoryTa] = useState('');
  const [description, setDescription] = useState('');
  const [descriptionTa, setDescriptionTa] = useState('');
  const [address, setAddress] = useState('');
  const [villageArea, setVillageArea] = useState('');
  const [city, setCity] = useState('');
  const [taluk, setTaluk] = useState('');
  const [pincode, setPincode] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [areaAcres, setAreaAcres] = useState('');
  const [hasWell, setHasWell] = useState(false);
  const [hasPumpSet, setHasPumpSet] = useState(false);
  const [hasFencing, setHasFencing] = useState(false);
  const [carAccess, setCarAccess] = useState(false);
  const [vanAccess, setVanAccess] = useState(false);
  const [busAccess, setBusAccess] = useState(false);
  const [groupVisitSuitable, setGroupVisitSuitable] = useState(false);
  const [hasDining, setHasDining] = useState(false);
  const [hasFarmStay, setHasFarmStay] = useState(false);
  const [farmStaySummary, setFarmStaySummary] = useState('');
  const [parkingInfo, setParkingInfo] = useState('');
  const [vehicleCapacity, setVehicleCapacity] = useState('');
  const [diningAreaInfo, setDiningAreaInfo] = useState('');
  const [bathroomCount, setBathroomCount] = useState('');
  const [toiletCount, setToiletCount] = useState('');
  const [restingRoomCount, setRestingRoomCount] = useState('');
  const [roadAccessInfo, setRoadAccessInfo] = useState('');
  const [publicContactPhone, setPublicContactPhone] = useState('');
  const [publicContactWhatsapp, setPublicContactWhatsapp] = useState('');
  const [publicContactConsent, setPublicContactConsent] = useState(false);
  const [presets, setPresets] = useState<CataloguePresetOption[]>([]);

  const targetKey = accessToken ? `${accessToken}:${farmId}` : null;

  useEffect(() => {
    if (!accessToken || !farmId) return;
    let cancelled = false;
    const key = `${accessToken}:${farmId}`;

    Promise.all([
      portalApiRequest<FarmDetailResponse>(`/farmer/farms/${farmId}`, { accessToken }),
      portalApiRequest<FarmStatusHistory>(`/farmer/farms/${farmId}/status`, { accessToken }),
      portalApiRequest<CataloguePresetOption[]>('/public/catalogues', {}).catch(() => []),
    ])
      .then(([res, statusRes, catalogueRows]) => {
        if (cancelled) return;
        setFarm(res);
        setStatusHistory(statusRes);
        setPresets(catalogueRows);
        setCategoryCode(res.categoryCode ?? '');
        setName(res.name);
        setNameTa(res.nameTa ?? '');
        setOwnerRelationship(res.ownerRelationship ?? '');
        setStory(res.story ?? '');
        setStoryTa(res.storyTa ?? '');
        setDescription(res.description ?? '');
        setDescriptionTa(res.descriptionTa ?? '');
        setAddress(res.address ?? '');
        setVillageArea(res.villageArea ?? '');
        setCity(res.city ?? '');
        setTaluk(res.taluk ?? '');
        setPincode(res.pincode ?? '');
        setLatitude(res.latitude !== null && res.latitude !== undefined ? String(res.latitude) : '');
        setLongitude(res.longitude !== null && res.longitude !== undefined ? String(res.longitude) : '');
        setAreaAcres(res.areaAcres !== null ? String(res.areaAcres) : '');
        setHasWell(Boolean(res.hasWell));
        setHasPumpSet(Boolean(res.hasPumpSet));
        setHasFencing(Boolean(res.hasFencing));
        setCarAccess(Boolean(res.carAccess));
        setVanAccess(Boolean(res.vanAccess));
        setBusAccess(Boolean(res.busAccess));
        setGroupVisitSuitable(Boolean(res.groupVisitSuitable));
        setHasDining(Boolean(res.hasDining));
        setHasFarmStay(Boolean(res.hasFarmStay));
        setFarmStaySummary(res.farmStaySummary ?? '');
        setParkingInfo(res.parkingInfo ?? '');
        setVehicleCapacity(res.vehicleCapacity !== null ? String(res.vehicleCapacity) : '');
        setDiningAreaInfo(res.diningAreaInfo ?? '');
        setBathroomCount(res.bathroomCount !== null ? String(res.bathroomCount) : '');
        setToiletCount(res.toiletCount !== null ? String(res.toiletCount) : '');
        setRestingRoomCount(res.restingRoomCount !== null ? String(res.restingRoomCount) : '');
        setRoadAccessInfo(res.roadAccessInfo ?? '');
        setPublicContactPhone(res.publicContactPhone ?? '');
        setPublicContactWhatsapp(res.publicContactWhatsapp ?? '');
        setPublicContactConsent(res.publicContactConsent);
        setErrorMsg(null);
        setLoadedKey(key);
      })
      .catch((err: ApiErrorPayload) => {
        if (cancelled) return;
        setErrorMsg(
          err.status === 401 || err.status === 403
            ? t.farmerPortal.messages.permissionDenied
            : err.message || t.farmerPortal.messages.unexpectedError
        );
        setLoadedKey(key);
      });

    return () => {
      cancelled = true;
    };
  }, [
    accessToken,
    farmId,
    reloadTick,
    t.farmerPortal.messages.permissionDenied,
    t.farmerPortal.messages.unexpectedError,
  ]);

  const loading = Boolean(targetKey) && loadedKey !== targetKey;

  async function saveDetails(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !farmId) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const payload = {
      categoryCode: categoryCode.trim() || null,
      name: name.trim() || undefined,
      nameTa: nameTa.trim() || null,
      ownerRelationship: ownerRelationship.trim() || null,
      story: story.trim() || null,
      storyTa: storyTa.trim() || null,
      description: description.trim() || null,
      descriptionTa: descriptionTa.trim() || null,
      address: address.trim() || null,
      villageArea: villageArea.trim() || null,
      city: city.trim() || null,
      taluk: taluk.trim() || null,
      pincode: pincode.trim() || null,
      latitude: parseOptionalCoord(latitude),
      longitude: parseOptionalCoord(longitude),
      areaAcres: toOptionalNum(areaAcres),
      hasWell,
      hasPumpSet,
      hasFencing,
      carAccess,
      vanAccess,
      busAccess,
      groupVisitSuitable,
      hasDining,
      hasFarmStay,
      farmStaySummary: farmStaySummary.trim() || null,
      parkingInfo: parkingInfo.trim() || null,
      vehicleCapacity: toOptionalNum(vehicleCapacity),
      diningAreaInfo: diningAreaInfo.trim() || null,
      bathroomCount: toOptionalNum(bathroomCount),
      toiletCount: toOptionalNum(toiletCount),
      restingRoomCount: toOptionalNum(restingRoomCount),
      roadAccessInfo: roadAccessInfo.trim() || null,
      publicContactPhone: publicContactPhone.trim() || null,
      publicContactWhatsapp: publicContactWhatsapp.trim() || null,
      publicContactConsent,
    };

    const parsed = updateFarmDetailsSchema.safeParse(payload);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? t.farmerPortal.messages.unexpectedError);
      return;
    }

    setSaving(true);
    try {
      const res = await portalApiRequest<{ revisionCreated: boolean; farm: FarmDetailResponse }>(
        `/farmer/farms/${farmId}`,
        { method: 'PATCH', accessToken, body: parsed.data }
      );
      setFarm(res.farm);
      setStatusMsg(
        res.revisionCreated
          ? t.farmerPortal.farms.messages.revisionCreated
          : t.farmerPortal.farms.messages.detailsSaved
      );
    } catch (err) {
      const apiErr = err as ApiErrorPayload;
      setErrorMsg(apiErr.message || t.farmerPortal.messages.unexpectedError);
    } finally {
      setSaving(false);
    }
  }

  if (!accessToken) {
    return (
      <ConsolePageHeader
        eyebrow={t.farmerPortal.eyebrow}
        title={t.farmerPortal.farms.myFarmsTitle}
        subtitle={t.farmerPortal.signInPrompt}
        actions={
          <ConsoleLinkButton href="/farmer/login" variant="primary">
            {t.farmerPortal.goToLogin}
          </ConsoleLinkButton>
        }
      />
    );
  }

  if (loading) {
    return <ConsoleLoading label={t.common.loading} />;
  }

  if (!farm) {
    return (
      <div className="space-y-4">
        <ConsoleLinkButton href="/farmer" variant="secondary">
          <ArrowLeftIcon size={14} />
          <span>{t.farmerPortal.farms.backToDashboard}</span>
        </ConsoleLinkButton>
        {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      </div>
    );
  }

  const readOnly = farm.status !== 'DRAFT' && farm.status !== 'CORRECTION_REQUESTED' && farm.status !== 'PUBLISHED';

  return (
    <div className="space-y-5">
      <FarmerFarmHeader
        farmId={farmId}
        locale={locale}
        accessToken={accessToken}
        activeTab="details"
        initialFarm={farm}
      />

      {farm.status === 'PAUSED' && statusHistory && !statusHistory.canFarmerResume && (
        <ConsoleAlert variant="alert" description={t.farmerPortal.farms.lifecycle.adminPausedNote} />
      )}

      {readOnly && (
        <ConsoleAlert variant="alert" description={t.farmerPortal.farms.messages.readOnlyStatus} />
      )}

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}

      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      {farm.revisions && farm.revisions.length > 0 && (
        <FarmerRevisionRequestsPanel
          farmId={farmId}
          farmStatus={farm.status}
          farmerUserId={farm.farmerUserId}
          accessToken={accessToken}
          revisions={farm.revisions}
          showEmptyAndHistory={false}
          currentValues={{
            name: farm.name,
            nameTa: farm.nameTa,
            story: farm.story,
            storyTa: farm.storyTa,
            description: farm.description,
            descriptionTa: farm.descriptionTa,
            address: farm.address,
            villageArea: farm.villageArea,
            city: farm.city,
            taluk: farm.taluk,
            pincode: farm.pincode,
            latitude: farm.latitude,
            longitude: farm.longitude,
            roadAccessInfo: farm.roadAccessInfo,
            parkingInfo: farm.parkingInfo,
            diningAreaInfo: farm.diningAreaInfo,
            farmStaySummary: farm.farmStaySummary,
            publicContactPhone: farm.publicContactPhone,
            publicContactWhatsapp: farm.publicContactWhatsapp,
          }}
          onResponded={(msg) => {
            setStatusMsg(msg);
            setReloadTick((n) => n + 1);
          }}
        />
      )}

      <form onSubmit={saveDetails} className="space-y-6">
        <section id="basic-info" className="portal-card rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-kumo-strong">
            {t.farmerPortal.farms.sections.basicInfo}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.nameEn}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.nameTa}
              </label>
              <input
                type="text"
                value={nameTa}
                onChange={(e) => setNameTa(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Farm Category
            </label>
            <select
              value={categoryCode}
              onChange={(e) => setCategoryCode(e.target.value)}
              disabled={readOnly}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select farm category (optional)</option>
              {presets
                .filter((p) => p.category === 'FARM_CATEGORY')
                .map((cat) => (
                  <option key={cat.id} value={cat.code}>
                    {pickBilingualText({ en: cat.labelEn, ta: cat.labelTa }, locale)}
                  </option>
                ))}
              {categoryCode &&
                !presets.some((p) => p.category === 'FARM_CATEGORY' && p.code === categoryCode) && (
                  <option value={categoryCode}>{categoryCode}</option>
                )}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              {t.farmerPortal.farms.fields.ownerRelationship}
            </label>
            <input
              type="text"
              value={ownerRelationship}
              onChange={(e) => setOwnerRelationship(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.storyEn}
              </label>
              <textarea
                rows={3}
                value={story}
                onChange={(e) => setStory(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.storyTa}
              </label>
              <textarea
                rows={3}
                value={storyTa}
                onChange={(e) => setStoryTa(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.descriptionEn}
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.descriptionTa}
              </label>
              <textarea
                rows={3}
                value={descriptionTa}
                onChange={(e) => setDescriptionTa(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </section>

        <section id="location-infra" className="portal-card rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-kumo-strong">
            {t.farmerPortal.farms.sections.locationInfra}
          </h2>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              {t.farmerPortal.farms.fields.address}
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.villageArea}
              </label>
              <input
                type="text"
                value={villageArea}
                onChange={(e) => setVillageArea(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.city}
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.taluk}
              </label>
              <input
                type="text"
                value={taluk}
                onChange={(e) => setTaluk(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.pincode}
              </label>
              <input
                type="text"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <FarmCoordinatesInputs
            latitude={latitude}
            longitude={longitude}
            onLatitudeChange={setLatitude}
            onLongitudeChange={setLongitude}
            disabled={readOnly}
          />
          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.areaAcres}
              </label>
              <input
                type="number"
                step="0.01"
                value={areaAcres}
                onChange={(e) => setAreaAcres(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.vehicleCapacity}
              </label>
              <input
                type="number"
                min={0}
                value={vehicleCapacity}
                onChange={(e) => setVehicleCapacity(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.bathroomCount}
              </label>
              <input
                type="number"
                min={0}
                value={bathroomCount}
                onChange={(e) => setBathroomCount(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.toiletCount}
              </label>
              <input
                type="number"
                min={0}
                value={toiletCount}
                onChange={(e) => setToiletCount(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.restingRoomCount}
              </label>
              <input
                type="number"
                min={0}
                value={restingRoomCount}
                onChange={(e) => setRestingRoomCount(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.parkingInfo}
              </label>
              <input
                type="text"
                value={parkingInfo}
                onChange={(e) => setParkingInfo(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.diningAreaInfo}
              </label>
              <input
                type="text"
                value={diningAreaInfo}
                onChange={(e) => setDiningAreaInfo(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.roadAccessInfo}
              </label>
              <input
                type="text"
                value={roadAccessInfo}
                onChange={(e) => setRoadAccessInfo(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.farmStaySummary}
              </label>
              <input
                type="text"
                value={farmStaySummary}
                onChange={(e) => setFarmStaySummary(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-3 text-sm text-slate-700">
            {[
              [hasWell, setHasWell, t.farmerPortal.farms.fields.hasWell],
              [hasPumpSet, setHasPumpSet, t.farmerPortal.farms.fields.hasPumpSet],
              [hasFencing, setHasFencing, t.farmerPortal.farms.fields.hasFencing],
              [carAccess, setCarAccess, t.farmerPortal.farms.fields.carAccess],
              [vanAccess, setVanAccess, t.farmerPortal.farms.fields.vanAccess],
              [busAccess, setBusAccess, t.farmerPortal.farms.fields.busAccess],
              [groupVisitSuitable, setGroupVisitSuitable, t.farmerPortal.farms.fields.groupVisitSuitable],
              [hasDining, setHasDining, t.farmerPortal.farms.fields.hasDining],
              [hasFarmStay, setHasFarmStay, t.farmerPortal.farms.fields.hasFarmStay],
            ].map(([checked, setter, label]) => (
              <label key={String(label)} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(checked)}
                  onChange={(e) => (setter as (v: boolean) => void)(e.target.checked)}
                />
                <span>{String(label)}</span>
              </label>
            ))}
          </div>
        </section>

        <section id="capacity-contact" className="portal-card rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-kumo-strong">
            {t.farmerPortal.farms.fields.publicContactPhone} &amp; {t.farmerPortal.farms.fields.publicContactWhatsapp}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.publicContactPhone}
              </label>
              <input
                type="tel"
                value={publicContactPhone}
                onChange={(e) => setPublicContactPhone(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t.farmerPortal.farms.fields.publicContactWhatsapp}
              </label>
              <input
                type="tel"
                value={publicContactWhatsapp}
                onChange={(e) => setPublicContactWhatsapp(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <label className="flex items-start gap-2.5 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={publicContactConsent}
              onChange={(e) => setPublicContactConsent(e.target.checked)}
              className="mt-1"
            />
            <span>{t.farmerPortal.farms.fields.publicContactConsent}</span>
          </label>
        </section>

        <div className="flex justify-end">
          <Button
            type="submit"
            variant="primary"
            disabled={saving || readOnly}
            loading={saving}
          >
            {saving ? t.farmerPortal.actions.saving : t.farmerPortal.farms.actions.saveDetails}
          </Button>
        </div>
      </form>
    </div>
  );
}

export default function FarmDetailPage() {
  return (
    <FarmerShell>
      {({ locale, accessToken }) => <FarmDetailEditor locale={locale} accessToken={accessToken} />}
    </FarmerShell>
  );
}
