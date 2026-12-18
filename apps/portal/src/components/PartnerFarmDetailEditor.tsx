'use client';

import { Badge, Button, Input, InputArea } from '@cloudflare/kumo';
import {
  ArrowLeftIcon,
  CalendarCheckIcon,
  CheckCircleIcon,
  CopyIcon,
  PaperPlaneRightIcon,
  PauseCircleIcon,
  PlayCircleIcon,
  SparkleIcon,
  UploadIcon,
} from '@phosphor-icons/react';
import {
  FarmStatus,
  MediaModerationStatus,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import { useRouter } from 'next/navigation';
import type { ChangeEvent, FormEvent } from 'react';
import { useEffect, useState } from 'react';
import {
  ApiErrorPayload,
  portalApiRequest,
  portalUploadRequest,
  resolveMediaUrl,
} from '../lib/portal-api';
import { FarmCoordinatesInputs, parseOptionalCoord } from './FarmCoordinatesInputs';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
  FarmStatusBadge,
  MediaStatusBadge,
} from './KumoConsolePrimitives';
import { PartnerShell } from './PartnerWorkspace';

interface PartnerFarmDetailData {
  id: string;
  categoryCode?: string | null;
  name: string;
  nameTa: string | null;
  ownerRelationship: string | null;
  story: string | null;
  storyTa: string | null;
  description: string | null;
  descriptionTa: string | null;
  address: string | null;
  city: string | null;
  villageArea: string | null;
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
  parkingInfo: string | null;
  vehicleCapacity: number | null;
  hasDining: boolean | null;
  diningAreaInfo: string | null;
  hasFarmStay: boolean | null;
  farmStaySummary: string | null;
  bathroomCount: number | null;
  toiletCount: number | null;
  restingRoomCount: number | null;
  roadAccessInfo: string | null;
  suggestedCapacity: number | null;
  approvedCapacity: number | null;
  publicContactPhone: string | null;
  publicContactWhatsapp: string | null;
  publicContactConsent: boolean;
  partnerBrandName: string | null;
  status: FarmStatus;
  canPartnerResume?: boolean;
  district: { id: string; nameEn: string; nameTa: string };
  media: Array<{ id: string; url: string; moderationStatus: MediaModerationStatus }>;
  verificationReviews: Array<{
    id: string;
    fromStatus: string;
    toStatus: string;
    reason: string | null;
    createdAt: string;
  }>;
  revisions: Array<{
    id: string;
    status: string;
    reviewReason: string | null;
    createdAt: string;
  }>;
  readiness: { ready: boolean; missing: string[] };
}

function PartnerFarmDetailInner({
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
  const t = getTranslations(locale);
  const router = useRouter();
  const apiPrefix = mode === 'franchise' ? '/franchise' : '/partner';
  const baseHref = mode === 'franchise' ? '/franchise' : '/partner';

  const [farm, setFarm] = useState<PartnerFarmDetailData | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [categoryCode, setCategoryCode] = useState('');
  const [categoryOptions, setCategoryOptions] = useState<
    Array<{ id: string; category: string; code: string; labelEn: string; labelTa: string | null }>
  >([]);
  const [name, setName] = useState('');
  const [nameTa, setNameTa] = useState('');
  const [ownerRelationship, setOwnerRelationship] = useState('');
  const [story, setStory] = useState('');
  const [storyTa, setStoryTa] = useState('');
  const [description, setDescription] = useState('');
  const [descriptionTa, setDescriptionTa] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [villageArea, setVillageArea] = useState('');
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
  const [parkingInfo, setParkingInfo] = useState('');
  const [vehicleCapacity, setVehicleCapacity] = useState('');
  const [hasDining, setHasDining] = useState(false);
  const [diningAreaInfo, setDiningAreaInfo] = useState('');
  const [hasFarmStay, setHasFarmStay] = useState(false);
  const [farmStaySummary, setFarmStaySummary] = useState('');
  const [bathroomCount, setBathroomCount] = useState('');
  const [toiletCount, setToiletCount] = useState('');
  const [restingRoomCount, setRestingRoomCount] = useState('');
  const [roadAccessInfo, setRoadAccessInfo] = useState('');
  const [publicContactPhone, setPublicContactPhone] = useState('');
  const [publicContactWhatsapp, setPublicContactWhatsapp] = useState('');
  const [publicContactConsent, setPublicContactConsent] = useState(false);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return Promise.all([
          portalApiRequest<PartnerFarmDetailData>(`${apiPrefix}/farms/${farmId}`, {
            accessToken,
          }),
          portalApiRequest<
            Array<{ id: string; category: string; code: string; labelEn: string; labelTa: string | null }>
          >('/public/catalogues', {}).catch(() => []),
        ]);
      })
      .then(([res, catalogues]) => {
        if (!active) return;
        setFarm(res);
        setCategoryOptions(catalogues.filter((c) => c.category === 'FARM_CATEGORY'));
        setCategoryCode(res.categoryCode || '');
        setName(res.name || '');
        setNameTa(res.nameTa || '');
        setOwnerRelationship(res.ownerRelationship || '');
        setStory(res.story || '');
        setStoryTa(res.storyTa || '');
        setDescription(res.description || '');
        setDescriptionTa(res.descriptionTa || '');
        setAddress(res.address || '');
        setCity(res.city || '');
        setVillageArea(res.villageArea || '');
        setTaluk(res.taluk || '');
        setPincode(res.pincode || '');
        setLatitude(res.latitude !== null && res.latitude !== undefined ? String(res.latitude) : '');
        setLongitude(res.longitude !== null && res.longitude !== undefined ? String(res.longitude) : '');
        setAreaAcres(res.areaAcres !== null && res.areaAcres !== undefined ? String(res.areaAcres) : '');
        setHasWell(Boolean(res.hasWell));
        setHasPumpSet(Boolean(res.hasPumpSet));
        setHasFencing(Boolean(res.hasFencing));
        setCarAccess(Boolean(res.carAccess));
        setVanAccess(Boolean(res.vanAccess));
        setBusAccess(Boolean(res.busAccess));
        setGroupVisitSuitable(Boolean(res.groupVisitSuitable));
        setParkingInfo(res.parkingInfo || '');
        setVehicleCapacity(res.vehicleCapacity !== null ? String(res.vehicleCapacity) : '');
        setHasDining(Boolean(res.hasDining));
        setDiningAreaInfo(res.diningAreaInfo || '');
        setHasFarmStay(Boolean(res.hasFarmStay));
        setFarmStaySummary(res.farmStaySummary || '');
        setBathroomCount(res.bathroomCount !== null ? String(res.bathroomCount) : '');
        setToiletCount(res.toiletCount !== null ? String(res.toiletCount) : '');
        setRestingRoomCount(res.restingRoomCount !== null ? String(res.restingRoomCount) : '');
        setRoadAccessInfo(res.roadAccessInfo || '');
        setPublicContactPhone(res.publicContactPhone || '');
        setPublicContactWhatsapp(res.publicContactWhatsapp || '');
        setPublicContactConsent(Boolean(res.publicContactConsent));
      })
      .catch((err) => {
        if (active) {
          setErrorMsg((err as ApiErrorPayload).message || 'Unable to load partner farm');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, apiPrefix, farmId, reloadTick]);

  async function handleSaveDetails(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const toOptionalInt = (raw: string) => {
      const n = raw.trim() ? Number.parseInt(raw, 10) : NaN;
      return Number.isFinite(n) ? n : null;
    };
    const toOptionalFloat = (raw: string) => {
      const n = raw.trim() ? Number(raw) : NaN;
      return Number.isFinite(n) && n > 0 ? n : null;
    };
    try {
      const res = await portalApiRequest<{ revisionCreated?: boolean }>(
        `${apiPrefix}/farms/${farmId}`,
        {
          method: 'PATCH',
          accessToken,
          body: {
            categoryCode: categoryCode.trim() || null,
            name: name.trim(),
            nameTa: nameTa.trim() || null,
            ownerRelationship: ownerRelationship.trim() || null,
            story: story.trim() || null,
            storyTa: storyTa.trim() || null,
            description: description.trim() || null,
            descriptionTa: descriptionTa.trim() || null,
            address: address.trim() || null,
            city: city.trim() || null,
            villageArea: villageArea.trim() || null,
            taluk: taluk.trim() || null,
            pincode: pincode.trim() || null,
            latitude: parseOptionalCoord(latitude),
            longitude: parseOptionalCoord(longitude),
            areaAcres: toOptionalFloat(areaAcres),
            hasWell,
            hasPumpSet,
            hasFencing,
            carAccess,
            vanAccess,
            busAccess,
            groupVisitSuitable,
            parkingInfo: parkingInfo.trim() || null,
            vehicleCapacity: toOptionalInt(vehicleCapacity),
            hasDining,
            diningAreaInfo: diningAreaInfo.trim() || null,
            hasFarmStay,
            farmStaySummary: farmStaySummary.trim() || null,
            bathroomCount: toOptionalInt(bathroomCount),
            toiletCount: toOptionalInt(toiletCount),
            restingRoomCount: toOptionalInt(restingRoomCount),
            roadAccessInfo: roadAccessInfo.trim() || null,
            publicContactPhone: publicContactPhone.trim() || null,
            publicContactWhatsapp: publicContactWhatsapp.trim() || null,
            publicContactConsent,
          },
        },
      );
      setStatusMsg(
        res.revisionCreated
          ? 'Revision submitted for TTPS Admin/Staff review without altering live published listing.'
          : 'Partner farm details updated.',
      );
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to save farm details');
    } finally {
      setBusy(false);
    }
  }

  async function handlePhotoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      await portalUploadRequest(`${apiPrefix}/farms/${farmId}/media`, formData, accessToken);
      setStatusMsg('Photo uploaded (awaiting moderation before public display).');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to upload photo');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitForReview() {
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`${apiPrefix}/farms/${farmId}/submit`, {
        method: 'POST',
        accessToken,
      });
      setStatusMsg('Farm submitted for TTPS Staff & Admin verification.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to submit farm for review');
    } finally {
      setBusy(false);
    }
  }

  async function handleLifecycle(action: 'pause' | 'resume' | 'clone-draft') {
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await portalApiRequest<{ id?: string }>(`${apiPrefix}/farms/${farmId}/${action}`, {
        method: 'POST',
        accessToken,
      });
      if (action === 'clone-draft' && res?.id) {
        router.push(`${baseHref}/farms/${res.id}`);
        return;
      }
      setStatusMsg(
        action === 'pause'
          ? 'Farm listing paused from public discovery.'
          : 'Farm listing resumed and live again.',
      );
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Lifecycle action failed');
    } finally {
      setBusy(false);
    }
  }

  if (loading && !farm) {
    return <ConsoleLoading label={t.common.loading} />;
  }

  if (!farm) {
    return (
      <div className="space-y-4">
        {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
        <ConsoleLinkButton href={baseHref}>
          <ArrowLeftIcon size={14} />
          <span>Back to Partner Console</span>
        </ConsoleLinkButton>
      </div>
    );
  }

  const canEdit =
    farm.status === 'DRAFT' || farm.status === 'CORRECTION_REQUESTED' || farm.status === 'PUBLISHED';
  const canSubmit = farm.status === 'DRAFT' || farm.status === 'CORRECTION_REQUESTED';

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={mode === 'partner' ? 'Independent Brand Farm' : 'TTPS Franchise Farm'}
        title={pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale)}
        subtitle={`${pickBilingualText(
          { en: farm.district.nameEn, ta: farm.district.nameTa },
          locale,
        )}${farm.partnerBrandName ? ` · Brand: ${farm.partnerBrandName}` : ''}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <FarmStatusBadge
              status={farm.status}
              label={t.farmerPortal.farms.statuses[farm.status]}
            />
            <ConsoleLinkButton href={`${baseHref}/farms/${farm.id}/offerings`}>
              <SparkleIcon size={14} />
              <span>Offerings &amp; Menu</span>
            </ConsoleLinkButton>
            <ConsoleLinkButton href={`${baseHref}/farms/${farm.id}/bookings`}>
              <CalendarCheckIcon size={14} />
              <span>Experiences &amp; Bookings</span>
            </ConsoleLinkButton>
            {farm.status === 'PUBLISHED' && (
              <Button
                size="sm"
                variant="secondary"
                icon={<PauseCircleIcon size={14} />}
                disabled={busy}
                onClick={() => void handleLifecycle('pause')}
              >
                Pause Farm
              </Button>
            )}
            {farm.status === 'PAUSED' && farm.canPartnerResume && (
              <Button
                size="sm"
                variant="primary"
                icon={<PlayCircleIcon size={14} />}
                disabled={busy}
                onClick={() => void handleLifecycle('resume')}
              >
                Resume Farm
              </Button>
            )}
            {farm.status === 'REJECTED' && (
              <Button
                size="sm"
                variant="primary"
                icon={<CopyIcon size={14} />}
                disabled={busy}
                onClick={() => void handleLifecycle('clone-draft')}
              >
                Copy to New Draft
              </Button>
            )}
            <ConsoleLinkButton href={baseHref}>
              <ArrowLeftIcon size={14} />
              <span>Back to Console</span>
            </ConsoleLinkButton>
          </div>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      {farm.status === 'PUBLISHED' && (
        <ConsoleAlert
          variant="info"
          title="Published Listing Revisions"
          description="Saving changes on a published farm creates a pending revision for Staff/Admin review so live customer details remain verified."
        />
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <ConsoleSection title="Farm Details & Public Contact">
            <form onSubmit={handleSaveDetails} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Farm Name (English)"
                  type="text"
                  required
                  disabled={!canEdit}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <Input
                  label="Farm Name (Tamil, optional)"
                  type="text"
                  disabled={!canEdit}
                  value={nameTa}
                  onChange={(e) => setNameTa(e.target.value)}
                />
                <Input
                  label="City / Town"
                  type="text"
                  disabled={!canEdit}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
                <Input
                  label="Village / Area"
                  type="text"
                  disabled={!canEdit}
                  value={villageArea}
                  onChange={(e) => setVillageArea(e.target.value)}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle">
                  Farm Category
                </label>
                <select
                  value={categoryCode}
                  onChange={(e) => setCategoryCode(e.target.value)}
                  disabled={!canEdit}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-strong"
                >
                  <option value="">Select farm category (optional)</option>
                  {categoryOptions.map((cat) => (
                    <option key={cat.id} value={cat.code}>
                      {pickBilingualText({ en: cat.labelEn, ta: cat.labelTa }, locale)}
                    </option>
                  ))}
                  {categoryCode && !categoryOptions.some((c) => c.code === categoryCode) && (
                    <option value={categoryCode}>{categoryCode}</option>
                  )}
                </select>
              </div>

              <Input
                label="Street / Landmark Address"
                type="text"
                disabled={!canEdit}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />

              <div className="grid gap-3 sm:grid-cols-4">
                <Input
                  label="Taluk"
                  type="text"
                  disabled={!canEdit}
                  value={taluk}
                  onChange={(e) => setTaluk(e.target.value)}
                />
                <Input
                  label="PIN Code"
                  type="text"
                  disabled={!canEdit}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                />
                <Input
                  label="Farm Size (Acres)"
                  type="number"
                  step="0.1"
                  min={0.1}
                  disabled={!canEdit}
                  value={areaAcres}
                  onChange={(e) => setAreaAcres(e.target.value)}
                />
                <Input
                  label="Owner / Host Role"
                  type="text"
                  disabled={!canEdit}
                  value={ownerRelationship}
                  onChange={(e) => setOwnerRelationship(e.target.value)}
                />
              </div>

              <FarmCoordinatesInputs
                latitude={latitude}
                longitude={longitude}
                onLatitudeChange={setLatitude}
                onLongitudeChange={setLongitude}
                disabled={!canEdit}
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <InputArea
                  rows={2}
                  label="Story (English, optional)"
                  disabled={!canEdit}
                  value={story}
                  onChange={(e) => setStory(e.target.value)}
                />
                <InputArea
                  rows={2}
                  label="Story (Tamil, optional)"
                  disabled={!canEdit}
                  value={storyTa}
                  onChange={(e) => setStoryTa(e.target.value)}
                />
              </div>

              <InputArea
                rows={3}
                label="Description (English)"
                disabled={!canEdit}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />

              <InputArea
                rows={2}
                label="Description (Tamil, optional)"
                disabled={!canEdit}
                value={descriptionTa}
                onChange={(e) => setDescriptionTa(e.target.value)}
              />

              <div className="space-y-3 rounded-xl border border-kumo-fill bg-kumo-elevated p-3.5 text-xs">
                <p className="font-semibold text-kumo-strong">
                  Infrastructure, Vehicle Access &amp; Hospitality
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      ['Well / Water Source', hasWell, setHasWell],
                      ['Pump Set', hasPumpSet, setHasPumpSet],
                      ['Fenced Perimeter', hasFencing, setHasFencing],
                      ['Car Access', carAccess, setCarAccess],
                      ['Van / Tempo Access', vanAccess, setVanAccess],
                      ['Bus Access', busAccess, setBusAccess],
                      ['Group Visits Suitable', groupVisitSuitable, setGroupVisitSuitable],
                      ['Traditional Dining', hasDining, setHasDining],
                      ['Farm Stay Available', hasFarmStay, setHasFarmStay],
                    ] as const
                  ).map(([label, checked, setter]) => (
                    <label key={label} className="flex items-center gap-2 text-kumo-default">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={checked}
                        onChange={(e) => setter(e.target.checked)}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-4">
                  <Input
                    label="Vehicle Parking Capacity"
                    type="number"
                    min={0}
                    disabled={!canEdit}
                    value={vehicleCapacity}
                    onChange={(e) => setVehicleCapacity(e.target.value)}
                  />
                  <Input
                    label="Bathrooms"
                    type="number"
                    min={0}
                    disabled={!canEdit}
                    value={bathroomCount}
                    onChange={(e) => setBathroomCount(e.target.value)}
                  />
                  <Input
                    label="Toilets"
                    type="number"
                    min={0}
                    disabled={!canEdit}
                    value={toiletCount}
                    onChange={(e) => setToiletCount(e.target.value)}
                  />
                  <Input
                    label="Resting Rooms"
                    type="number"
                    min={0}
                    disabled={!canEdit}
                    value={restingRoomCount}
                    onChange={(e) => setRestingRoomCount(e.target.value)}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Road Access Directions"
                    type="text"
                    disabled={!canEdit}
                    value={roadAccessInfo}
                    onChange={(e) => setRoadAccessInfo(e.target.value)}
                  />
                  <Input
                    label="Parking Notes"
                    type="text"
                    disabled={!canEdit}
                    value={parkingInfo}
                    onChange={(e) => setParkingInfo(e.target.value)}
                  />
                  <Input
                    label="Dining Area Info"
                    type="text"
                    disabled={!canEdit}
                    value={diningAreaInfo}
                    onChange={(e) => setDiningAreaInfo(e.target.value)}
                  />
                  <Input
                    label="Farm Stay Summary"
                    type="text"
                    disabled={!canEdit}
                    value={farmStaySummary}
                    onChange={(e) => setFarmStaySummary(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Public Contact Phone"
                  type="tel"
                  disabled={!canEdit}
                  value={publicContactPhone}
                  onChange={(e) => setPublicContactPhone(e.target.value)}
                />
                <Input
                  label="Public WhatsApp Number"
                  type="tel"
                  disabled={!canEdit}
                  value={publicContactWhatsapp}
                  onChange={(e) => setPublicContactWhatsapp(e.target.value)}
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-kumo-default">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={publicContactConsent}
                  onChange={(e) => setPublicContactConsent(e.target.checked)}
                />
                <span>
                  I authorize TTPS to display these public farm phone and WhatsApp details to
                  visitors.
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <Button type="submit" variant="primary" disabled={!canEdit || busy} loading={busy}>
                  {farm.status === 'PUBLISHED' ? 'Submit Revision for Review' : 'Save Farm Details'}
                </Button>
                {canSubmit && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy || !farm.readiness.ready}
                    onClick={() => void handleSubmitForReview()}
                    icon={<PaperPlaneRightIcon size={14} />}
                  >
                    Submit for Verification
                  </Button>
                )}
              </div>
            </form>
          </ConsoleSection>

          <ConsoleSection
            title={`Farm Photos (${farm.media.length})`}
            actions={
              canSubmit ? (
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-kumo-fill bg-kumo-base px-3 py-1.5 text-xs font-medium text-kumo-strong hover:bg-kumo-elevated">
                  <UploadIcon size={14} />
                  <span>Upload Photo</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handlePhotoUpload(e)}
                    className="hidden"
                  />
                </label>
              ) : undefined
            }
          >
            {farm.media.length === 0 ? (
              <p className="text-xs text-kumo-subtle">
                Upload at least one verified farm photo before submitting for review.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                {farm.media.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-lg border border-kumo-fill bg-kumo-elevated p-2 text-xs space-y-2"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={resolveMediaUrl(m.url)}
                      alt={farm.name}
                      className="h-28 w-full rounded object-cover"
                    />
                    <MediaStatusBadge
                      status={m.moderationStatus}
                      label={t.farmerPortal.farms.photoStatuses[m.moderationStatus]}
                    />
                  </div>
                ))}
              </div>
            )}
          </ConsoleSection>
        </div>

        <div className="space-y-5">
          <ConsoleSection title="Submission Readiness">
            {farm.readiness.ready ? (
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                <CheckCircleIcon size={16} weight="duotone" />
                <span>All required onboarding items are complete.</span>
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                <Badge variant="orange">Items Needed Before Submit</Badge>
                <ul className="list-disc pl-4 space-y-1 text-kumo-subtle">
                  {farm.readiness.missing.map((item) => {
                    const lc = t.farmerPortal.farms.lifecycle;
                    const label =
                      item === 'missingName'
                        ? lc.missingName
                        : item === 'missingLocation'
                          ? lc.missingLocation
                          : item === 'missingPhoto'
                            ? lc.missingPhoto
                            : item === 'closedDistrict'
                              ? lc.closedDistrict
                              : item;
                    return <li key={item}>{label}</li>;
                  })}
                </ul>
              </div>
            )}
          </ConsoleSection>

          <ConsoleSection title={`Verification History (${farm.verificationReviews.length})`}>
            {farm.verificationReviews.length === 0 ? (
              <p className="text-xs text-kumo-subtle">No verification reviews recorded yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {farm.verificationReviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-lg border border-kumo-fill bg-kumo-elevated p-2.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold text-kumo-strong">
                      <span>
                        {rev.fromStatus} → {rev.toStatus}
                      </span>
                      <span className="font-normal text-kumo-subtle">
                        {new Date(rev.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    {rev.reason && <p className="text-kumo-subtle">{rev.reason}</p>}
                  </div>
                ))}
              </div>
            )}
          </ConsoleSection>
        </div>
      </div>
    </div>
  );
}

export function PartnerFarmDetailEditor({
  mode,
  farmId,
}: {
  mode: 'franchise' | 'partner';
  farmId: string;
}) {
  return (
    <PartnerShell mode={mode}>
      {({ locale, accessToken }) => (
        <PartnerFarmDetailInner
          mode={mode}
          farmId={farmId}
          locale={locale}
          accessToken={accessToken}
        />
      )}
    </PartnerShell>
  );
}
