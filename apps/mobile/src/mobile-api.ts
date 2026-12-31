import { FarmEventDto, PublicAnalyticsEventType, RoleCode, SupportedLocale } from '@ttps/shared';
import {
  MobileSessionTokens,
  clearMobileTokens,
  readMobileTokens,
  saveMobileTokens,
} from './lib/session-storage';

export interface MobileDistrictItem {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  state: string;
}

export interface MobileCategorySummary {
  code: string;
  labelEn: string;
  labelTa: string;
}

export interface MobileCatalogueItem {
  id: string;
  category: 'FARM_CATEGORY' | 'ACTIVITY_TAG' | 'FACILITY_PRESET';
  code: string;
  labelEn: string;
  labelTa: string;
  imageUrl?: string | null;
  sortOrder: number;
  verifiedFarmCount?: number;
}

export interface MobileCursorPagination {
  nextCursor: string | null;
  prevCursor: string | null;
  hasNextPage: boolean;
  hasPrevPage: boolean;
  totalCount?: number;
}

export interface MobileFarmCardItem {
  id: string;
  slug: string;
  name: string;
  nameTa: string | null;
  averageRating?: number | null;
  reviewCount?: number;
  city: string | null;
  villageArea: string | null;
  taluk?: string | null;
  partnerType: 'NONE' | 'FRANCHISE' | 'INDEPENDENT';
  partnerBrandName: string | null;
  categoryCode?: string | null;
  category?: MobileCategorySummary | null;
  approvedCapacity: number | null;
  hasDining: boolean | null;
  hasFarmStay: boolean | null;
  groupVisitSuitable: boolean | null;
  district: { id: string; code: string; nameEn: string; nameTa: string };
  media: Array<{ id: string; url: string; isCover: boolean }>;
  isSponsored?: boolean;
  sponsoredLabel?: 'Promoted' | null;
  campaignId?: string | null;
  placementType?: 'SPONSORED' | 'ORGANIC';
  searchPosition?: number;
}

export interface MobileFarmDetail extends MobileFarmCardItem {
  story: string | null;
  storyTa: string | null;
  description: string | null;
  descriptionTa: string | null;
  farmerId?: string | null;
  farmerDisplayName?: string | null;
  partnerProfile?: {
    businessBrandName: string | null;
    description: string | null;
    websiteUrl: string | null;
  } | null;
  address: string | null;
  taluk: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  areaAcres?: number | null;
  roadAccessInfo: string | null;
  parkingInfo: string | null;
  vehicleCapacity?: number | null;
  diningAreaInfo?: string | null;
  bathroomCount?: number | null;
  toiletCount?: number | null;
  restingRoomCount?: number | null;
  carAccess: boolean | null;
  vanAccess: boolean | null;
  busAccess: boolean | null;
  farmStaySummary: string | null;
  capacityInformationalOnly: boolean;
  publicContactPhone: string | null;
  publicContactWhatsapp: string | null;
  activities: Array<{
    id: string;
    nameEn: string;
    nameTa: string | null;
    descriptionEn?: string | null;
    descriptionTa?: string | null;
    imageUrl?: string | null;
  }>;
  facilities: Array<{
    id: string;
    nameEn: string;
    nameTa: string | null;
    descriptionEn?: string | null;
    descriptionTa?: string | null;
  }>;
  foodItems: Array<{
    id: string;
    nameEn: string;
    nameTa: string | null;
    descriptionEn?: string | null;
    descriptionTa?: string | null;
    mealType: string | null;
  }>;
}

export const PRODUCTION_API_URL = 'https://thatha-prod.thathathotam.com';
export const PRODUCTION_WEB_URL = 'https://thathathotam.com';

export function getMobileApiBaseUrl(): string {
  const configured = process.env['EXPO_PUBLIC_API_URL'];
  if (configured && configured.trim().length > 0) {
    return configured.trim().replace(/\/+$/, '');
  }
  const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
  return isDev ? 'http://127.0.0.1:4000' : PRODUCTION_API_URL;
}

export function getMobileWebBaseUrl(): string {
  const configured = process.env['EXPO_PUBLIC_WEB_URL'];
  if (configured && configured.trim().length > 0) {
    return configured.trim().replace(/\/+$/, '');
  }
  const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
  return isDev ? 'http://127.0.0.1:3000' : PRODUCTION_WEB_URL;
}

export function resolveMobileMediaUrl(url: string, baseUrl = getMobileApiBaseUrl()): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${baseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
}

export interface PublicFarmsFilterParams {
  search?: string;
  districtId?: string;
  categoryCode?: string;
  activityId?: string;
  activityCode?: string;
  city?: string;
  hasDining?: boolean;
  hasFarmStay?: boolean;
  groupVisitSuitable?: boolean;
  sort?: 'newest' | 'top_rated';
  cursor?: string | null;
  limit?: number;
}

export function buildPublicFarmsQueryString(filters: PublicFarmsFilterParams): string {
  const params = new URLSearchParams();
  if (filters.search?.trim()) params.set('search', filters.search.trim());
  if (filters.districtId) params.set('districtId', filters.districtId);
  if (filters.categoryCode) params.set('categoryCode', filters.categoryCode);
  if (filters.activityId) params.set('activityId', filters.activityId);
  if (filters.activityCode) params.set('activityCode', filters.activityCode);
  if (filters.city?.trim()) params.set('city', filters.city.trim());
  if (filters.hasDining) params.set('hasDining', 'true');
  if (filters.hasFarmStay) params.set('hasFarmStay', 'true');
  if (filters.groupVisitSuitable) params.set('groupVisitSuitable', 'true');
  if (filters.sort) params.set('sort', filters.sort);
  if (filters.cursor) params.set('cursor', filters.cursor);
  if (filters.limit) params.set('limit', String(filters.limit));
  return params.toString();
}

export function buildGoogleMapsDirectionsUrl(latitude: number, longitude: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
}

export function buildPhoneCallUrl(phone: string): string {
  return `tel:${phone.trim()}`;
}

export function buildWhatsAppUrl(whatsapp: string): string {
  const digits = whatsapp.replace(/[^0-9]/g, '');
  return `https://wa.me/${digits}`;
}

export async function fetchMobilePublicEvents(params?: {
  districtId?: string;
  farmId?: string;
  limit?: number;
}): Promise<FarmEventDto[]> {
  const sp = new URLSearchParams();
  if (params?.districtId) sp.set('districtId', params.districtId);
  if (params?.farmId) sp.set('farmId', params.farmId);
  if (params?.limit) sp.set('limit', String(params.limit));
  const qs = sp.toString();
  const res = await fetch(`${getMobileApiBaseUrl()}/public/events${qs ? `?${qs}` : ''}`);
  if (!res.ok) {
    return [];
  }
  return (await res.json()) as FarmEventDto[];
}

export async function fetchMobileDistricts(): Promise<MobileDistrictItem[]> {
  const res = await fetch(`${getMobileApiBaseUrl()}/districts`);
  if (!res.ok) throw new Error('Unable to load live districts');
  return (await res.json()) as MobileDistrictItem[];
}

export async function fetchMobileCatalogues(params?: {
  districtId?: string;
}): Promise<MobileCatalogueItem[]> {
  const sp = new URLSearchParams();
  if (params?.districtId) sp.set('districtId', params.districtId);
  const qs = sp.toString();
  const res = await fetch(`${getMobileApiBaseUrl()}/public/catalogues${qs ? `?${qs}` : ''}`);
  if (!res.ok) throw new Error('Unable to load farm categories');
  return (await res.json()) as MobileCatalogueItem[];
}

export async function fetchMobileFarmsPage(
  filters: PublicFarmsFilterParams,
  signal?: AbortSignal,
): Promise<{ items: MobileFarmCardItem[]; pagination: MobileCursorPagination }> {
  const qs = buildPublicFarmsQueryString(filters);
  const res = await fetch(`${getMobileApiBaseUrl()}/public/farms${qs ? `?${qs}` : ''}`, {
    signal,
  });
  if (!res.ok) throw new Error('Unable to load verified farms');
  return (await res.json()) as {
    items: MobileFarmCardItem[];
    pagination: MobileCursorPagination;
  };
}

export async function fetchMobileFarms(
  filters: PublicFarmsFilterParams,
): Promise<MobileFarmCardItem[]> {
  const page = await fetchMobileFarmsPage(filters);
  return page.items;
}

export async function fetchMobileFarmBySlug(slug: string): Promise<MobileFarmDetail> {
  const res = await fetch(`${getMobileApiBaseUrl()}/public/farms/${encodeURIComponent(slug)}`);
  if (!res.ok) throw new Error('Verified farm listing not found');
  return (await res.json()) as MobileFarmDetail;
}

export function trackMobileEvent(payload: {
  eventType: PublicAnalyticsEventType;
  farmId?: string;
  districtId?: string;
  locale: SupportedLocale;
  searchQuery?: string;
}): void {
  fetch(`${getMobileApiBaseUrl()}/public/analytics/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, platform: 'mobile' }),
  }).catch(() => {});
}

export function recordMobileSearchImpressions(payload: {
  searchSessionId: string;
  districtId?: string;
  items: Array<{
    farmId: string;
    campaignId?: string | null;
    placementType: 'SPONSORED' | 'ORGANIC';
    position: number;
  }>;
}): void {
  if (payload.items.length === 0) return;
  fetch(`${getMobileApiBaseUrl()}/public/promotions/impression`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

export function recordMobileFarmClick(payload: {
  farmId: string;
  campaignId?: string | null;
  searchSessionId?: string;
  clickSource: 'SPONSORED_SEARCH' | 'ORGANIC_SEARCH' | 'FEATURED' | 'HOME';
}): void {
  fetch(`${getMobileApiBaseUrl()}/public/promotions/click`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

export interface MobileExperienceItem {
  id: string;
  titleEn: string;
  titleTa: string | null;
  descriptionEn?: string | null;
  descriptionTa?: string | null;
  pricePerPersonPaise: number;
  durationMinutes: number;
  minGuests?: number;
  maxGuests?: number | null;
  category?: string | null;
  durationDays?: number | null;
  validFrom?: string | null;
  validTo?: string | null;
  seasonalNotes?: string | null;
}

export interface MobileCommercialTerms {
  platformFeePaise: number;
  fullRefundNoticeHours: number;
  partialRefundNoticeHours: number;
  partialRefundBps: number;
}

export interface MobileSlotItem {
  id: string;
  experienceId: string;
  slotDate: string;
  startTime: string;
  endTime: string;
  remainingSeats: number;
  bookedOnDate?: boolean;
  bookable?: boolean;
  status: string;
}

export interface MobilePaymentOptions {
  razorpayEnabled: boolean;
  sandboxEnabled: boolean;
  offlineEnabled: boolean;
}

export interface MobileReviewsResponse {
  total: number;
  averageRating: number | null;
  ratingBreakdown?: Record<number, number>;
  reviews: Array<{
    id: string;
    rating: number;
    comment: string | null;
    hostReply?: string | null;
    hostRepliedAt?: string | null;
    reviewerName: string;
  }>;
}

export async function fetchMobileFarmAvailability(slug: string): Promise<{
  experiences: MobileExperienceItem[];
  slots: MobileSlotItem[];
  paymentOptions?: MobilePaymentOptions;
  commercialTerms?: MobileCommercialTerms;
}> {
  const res = await fetch(`${getMobileApiBaseUrl()}/public/farms/${encodeURIComponent(slug)}/availability`);
  if (!res.ok) return { experiences: [], slots: [] };
  return (await res.json()) as {
    experiences: MobileExperienceItem[];
    slots: MobileSlotItem[];
    paymentOptions?: MobilePaymentOptions;
    commercialTerms?: MobileCommercialTerms;
  };
}

export function hasMobileTokenStorage() {
  return readMobileTokens();
}

let cachedMobileCoords: { latitude: number; longitude: number } | null = null;

async function getMobileVisitorCoords(): Promise<{ latitude: number; longitude: number } | null> {
  if (cachedMobileCoords) return cachedMobileCoords;
  try {
    const Location = await import('expo-location');
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') return null;
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    cachedMobileCoords = {
      latitude: Number(pos.coords.latitude.toFixed(4)),
      longitude: Number(pos.coords.longitude.toFixed(4)),
    };
    return cachedMobileCoords;
  } catch {
    return null;
  }
}

export async function submitMobileFarmLead(payload: {
  farmId: string;
  action: 'profile_viewed' | 'call_clicked' | 'whatsapp_clicked';
  guestName?: string;
  guestPhone?: string;
  guestLocation?: string;
}): Promise<void> {
  const stored = await readMobileTokens().catch(() => null);
  if (!stored?.accessToken && payload.action === 'profile_viewed') {
    return;
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  let coords: { latitude: number; longitude: number } | null = null;
  if (stored?.accessToken) {
    headers['Authorization'] = `Bearer ${stored.accessToken}`;
    if (!payload.guestLocation) {
      coords = await getMobileVisitorCoords();
    }
  }
  await fetch(`${getMobileApiBaseUrl()}/public/farms/lead`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...payload,
      ...(coords ? { latitude: coords.latitude, longitude: coords.longitude } : {}),
      platform: 'mobile',
    }),
  }).catch(() => {});
}

export interface MobileFarmerProfile {
  id: string;
  displayName: string;
  bio: string | null;
  memberSince: string;
  totalFarms: number;
  districts: Array<{ id: string; nameEn: string; nameTa: string }>;
  ratingSummary: {
    averageRating: number | null;
    totalReviews: number;
    breakdown: Record<number, number>;
  };
  farms: Array<{
    id: string;
    slug: string;
    name: string;
    nameTa: string | null;
    city: string | null;
    villageArea: string | null;
    hasDining: boolean | null;
    hasFarmStay: boolean | null;
    approvedCapacity: number | null;
    district: { id: string; code: string; nameEn: string; nameTa: string };
    coverUrl: string | null;
    averageRating: number | null;
    reviewCount: number;
  }>;
  recentReviews: Array<{
    id: string;
    rating: number;
    comment: string | null;
    hostReply: string | null;
    hostRepliedAt: string | null;
    reviewerName: string;
    createdAt: string;
    farmSlug: string;
    farmName: string;
    farmNameTa: string | null;
  }>;
}

export async function fetchMobileFarmerProfile(farmerId: string): Promise<MobileFarmerProfile> {
  const res = await fetch(
    `${getMobileApiBaseUrl()}/public/farmers/${encodeURIComponent(farmerId)}`,
  );
  if (!res.ok) throw new Error('Farmer profile not found');
  return (await res.json()) as MobileFarmerProfile;
}

export async function fetchMobileFarmReviews(slug: string): Promise<MobileReviewsResponse> {
  const res = await fetch(`${getMobileApiBaseUrl()}/public/farms/${encodeURIComponent(slug)}/reviews`);
  if (!res.ok) return { total: 0, averageRating: null, reviews: [] };
  return (await res.json()) as MobileReviewsResponse;
}

export type MobileRefundStatus = 'REQUESTED' | 'APPROVED' | 'PROCESSED' | 'FAILED' | 'REJECTED';

export interface MobileRefundItem {
  id: string;
  amountPaise: number;
  status: MobileRefundStatus | string;
  reason?: string | null;
  providerRefundId?: string | null;
  processedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MobileBookingReviewItem {
  id: string;
  rating: number;
  comment: string | null;
  moderationStatus?: string;
  createdAt?: string;
}

export interface MobileBookingItem {
  id: string;
  bookingCode: string;
  status: string;
  slotDate?: string;
  endSlotDate?: string | null;
  daysCount?: number;
  expiresAt?: string | null;
  guestCount: number;
  subtotalPaise?: number;
  platformFeePaise?: number;
  totalPayablePaise: number;
  currency?: string;
  fullRefundNoticeHours?: number;
  partialRefundNoticeHours?: number;
  partialRefundBps?: number;
  cancellationReason?: string | null;
  cancelledAt?: string | null;
  farm: { id?: string; slug?: string; name: string; nameTa: string | null; city?: string | null };
  experience: { id?: string; titleEn: string; titleTa: string | null; durationMinutes?: number };
  slot: { id?: string; slotDate: string; startTime: string; endTime: string };
  qrPass: { passCode: string; signature: string; status: string } | null;
  payments?: Array<{
    id: string;
    status: string;
    provider: string;
    amountPaise: number;
    currency: string;
  }>;
  refunds?: MobileRefundItem[];
  review: MobileBookingReviewItem | null;
}

export interface MobileCreateBookingRequest {
  farmId: string;
  experienceId: string;
  slotId: string;
  slotIds?: string[];
  guestCount: number;
  idempotencyKey: string;
  provider?: 'RAZORPAY' | 'SANDBOX' | 'OFFLINE';
  guestNotes?: string;
}

export interface MobileCreateBookingResponse {
  idempotentReplay: boolean;
  booking: {
    id: string;
    bookingCode: string;
    status: string;
    slotDate: string;
    endSlotDate?: string | null;
    daysCount?: number;
    expiresAt: string | null;
    guestCount: number;
    subtotalPaise: number;
    platformFeePaise: number;
    totalPayablePaise: number;
    currency: string;
  };
  payment: {
    id: string;
    status: string;
    provider: string;
    amountPaise: number;
    currency: string;
  };
  checkout?: Record<string, unknown>;
}

export function computeRemainingHoldSeconds(
  expiresAt: string | null | undefined,
  nowMs: number = Date.now(),
  serverOffsetMs = 0,
): number {
  if (!expiresAt) return 0;
  const expiryMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(expiryMs)) return 0;
  const adjustedNow = nowMs + serverOffsetMs;
  return Math.max(0, Math.floor((expiryMs - adjustedNow) / 1000));
}

export async function createCustomerBooking(
  body: MobileCreateBookingRequest,
): Promise<MobileCreateBookingResponse> {
  return mobileCustomerRequest<MobileCreateBookingResponse>('/customer/bookings', {
    method: 'POST',
    body,
  });
}

export async function fetchCustomerBookingsPage(params: {
  cursor?: string | null;
  limit?: number;
  status?: string;
} = {}): Promise<{ items: MobileBookingItem[]; pagination: MobileCursorPagination }> {
  const qs = new URLSearchParams();
  if (params.cursor) qs.set('cursor', params.cursor);
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.status) qs.set('status', params.status);
  const suffix = qs.toString();
  return mobileCustomerRequest<{ items: MobileBookingItem[]; pagination: MobileCursorPagination }>(
    `/customer/bookings${suffix ? `?${suffix}` : ''}`,
  );
}

export interface MobileRazorpayCheckoutSession {
  mode: 'RAZORPAY';
  keyId: string;
  orderId: string;
  amountPaise: number;
  currency: string;
  bookingCode: string;
  expiresAt: string | null;
}

export interface MobileRazorpayVerifyRequest {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

export interface MobileRazorpayVerifyResponse {
  alreadySettled?: boolean;
  booking?: MobileBookingItem;
  payment?: { id: string; status: string; provider: string };
}

export async function getRazorpayCheckoutSession(
  bookingId: string,
): Promise<MobileRazorpayCheckoutSession> {
  return mobileCustomerRequest<MobileRazorpayCheckoutSession>(
    `/customer/bookings/${encodeURIComponent(bookingId)}/razorpay/checkout`,
    { method: 'POST' },
  );
}

export async function verifyRazorpayPayment(
  bookingId: string,
  dto: MobileRazorpayVerifyRequest,
): Promise<MobileRazorpayVerifyResponse> {
  return mobileCustomerRequest<MobileRazorpayVerifyResponse>(
    `/customer/bookings/${encodeURIComponent(bookingId)}/razorpay/verify`,
    { method: 'POST', body: dto },
  );
}

export async function confirmSandboxPayment(
  bookingId: string,
  outcome: 'CAPTURED' | 'FAILED' = 'CAPTURED',
): Promise<{ booking?: MobileBookingItem; payment?: { id: string; status: string; provider: string } }> {
  return mobileCustomerRequest(
    `/customer/bookings/${encodeURIComponent(bookingId)}/pay-sandbox`,
    { method: 'POST', body: { outcome } },
  );
}

export async function fetchCustomerBookingById(bookingId: string): Promise<MobileBookingItem> {
  return mobileCustomerRequest<MobileBookingItem>(
    `/customer/bookings/${encodeURIComponent(bookingId)}`,
  );
}

export async function cancelCustomerBooking(
  bookingId: string,
  reason: string,
): Promise<{ booking: MobileBookingItem; refund: MobileRefundItem | null }> {
  return mobileCustomerRequest<{ booking: MobileBookingItem; refund: MobileRefundItem | null }>(
    `/customer/bookings/${encodeURIComponent(bookingId)}/cancel`,
    {
      method: 'POST',
      body: { reason: reason.trim() },
    },
  );
}

export async function submitCustomerBookingReview(
  bookingId: string,
  dto: { rating: number; comment?: string },
): Promise<MobileBookingReviewItem> {
  return mobileCustomerRequest<MobileBookingReviewItem>(
    `/customer/bookings/${encodeURIComponent(bookingId)}/review`,
    {
      method: 'POST',
      body: {
        rating: dto.rating,
        ...(dto.comment?.trim() ? { comment: dto.comment.trim() } : {}),
      },
    },
  );
}

export interface MobileAuthUserSummary {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string | null;
  emailVerified: boolean;
  roles: RoleCode[];
  mfaEnabled: boolean;
}

export interface MobileAuthTokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  emailVerificationStatus?: 'SENT' | 'ALREADY_VERIFIED' | 'FAILED_DELIVERY' | 'UNCONFIGURED';
  user: MobileAuthUserSummary;
}

export interface MobileAuthenticatedActor {
  userId: string;
  sessionId: string;
  email: string | null;
  phone: string | null;
  fullName: string | null;
  preferredLocale: SupportedLocale;
  roles: RoleCode[];
  permissions: string[];
  districtScopes: string[];
  mfaEnabled: boolean;
  mfaVerified: boolean;
}

export interface MobileCustomerProfile {
  id: string;
  email: string | null;
  emailVerified: boolean;
  phone: string | null;
  phoneVerified: boolean;
  fullName: string | null;
  preferredLocale: SupportedLocale;
}

export class MobileApiError extends Error {
  status: number;
  code?: string;
  details?: Record<string, unknown>;

  constructor(
    status: number,
    message: string,
    code?: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'MobileApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let inflightRefresh: Promise<MobileSessionTokens | null> | null = null;
const sessionExpiredListeners = new Set<() => void>();

export function onMobileSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

function notifySessionExpired(): void {
  for (const listener of sessionExpiredListeners) {
    listener();
  }
}

export async function refreshMobileSession(): Promise<MobileSessionTokens | null> {
  if (inflightRefresh) return inflightRefresh;

  inflightRefresh = (async () => {
    const current = await readMobileTokens();
    if (!current?.refreshToken) {
      await clearMobileTokens();
      return null;
    }

    try {
      const res = await fetch(`${getMobileApiBaseUrl()}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });

      if (!res.ok) {
        await clearMobileTokens();
        notifySessionExpired();
        return null;
      }

      const data = (await res.json()) as Partial<MobileAuthTokenResponse>;
      if (!data.accessToken || !data.refreshToken) {
        await clearMobileTokens();
        notifySessionExpired();
        return null;
      }

      const rotated: MobileSessionTokens = {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
      };
      await saveMobileTokens(rotated);
      return rotated;
    } catch {
      return null;
    } finally {
      inflightRefresh = null;
    }
  })();

  return inflightRefresh;
}

export async function mobileCustomerRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    accessToken?: string | null;
    skipRefresh?: boolean;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const execute = async (bearerToken: string | null | undefined) => {
    const headers: Record<string, string> = {};
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (bearerToken) headers['Authorization'] = `Bearer ${bearerToken}`;
    return fetch(`${getMobileApiBaseUrl()}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  };

  const stored = options.accessToken ? null : await readMobileTokens();
  const initialToken = options.accessToken ?? stored?.accessToken ?? null;
  let res = await execute(initialToken);

  if (res.status === 401 && !options.skipRefresh) {
    const refreshed = await refreshMobileSession();
    if (refreshed?.accessToken) {
      res = await execute(refreshed.accessToken);
    }
  }

  const payload = (await res.json().catch(() => null)) as {
    message?: string;
    code?: string;
    details?: Record<string, unknown>;
  } | null;

  if (!res.ok) {
    throw new MobileApiError(
      res.status,
      payload?.message || `Request failed (${res.status})`,
      payload?.code,
      payload?.details,
    );
  }
  return payload as T;
}

export async function loginCustomer(
  identifier: string,
  password: string,
): Promise<MobileAuthTokenResponse> {
  const res = await mobileCustomerRequest<MobileAuthTokenResponse>('/auth/login', {
    method: 'POST',
    body: { identifier: identifier.trim(), password },
    skipRefresh: true,
  });
  await saveMobileTokens({ accessToken: res.accessToken, refreshToken: res.refreshToken });
  return res;
}

export async function registerCustomer(input: {
  fullName: string;
  email: string;
  phone?: string;
  password: string;
}): Promise<MobileAuthTokenResponse> {
  const res = await mobileCustomerRequest<MobileAuthTokenResponse>('/auth/register', {
    method: 'POST',
    body: {
      role: 'CUSTOMER',
      fullName: input.fullName.trim(),
      email: input.email.trim(),
      ...(input.phone?.trim() ? { phone: input.phone.trim() } : {}),
      password: input.password,
    },
    skipRefresh: true,
  });
  await saveMobileTokens({ accessToken: res.accessToken, refreshToken: res.refreshToken });
  return res;
}

export async function fetchAuthMe(accessToken?: string | null): Promise<MobileAuthenticatedActor> {
  return mobileCustomerRequest<MobileAuthenticatedActor>('/auth/me', { accessToken });
}

export async function fetchCustomerProfile(
  accessToken?: string | null,
): Promise<MobileCustomerProfile> {
  return mobileCustomerRequest<MobileCustomerProfile>('/customer/profile', { accessToken });
}

export async function logoutCustomerSession(): Promise<void> {
  const current = await readMobileTokens();
  const revoke = (token: string) =>
    fetch(`${getMobileApiBaseUrl()}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });

  try {
    if (current?.accessToken) {
      const res = await revoke(current.accessToken).catch(() => null);
      if (res && res.status === 401 && current.refreshToken) {
        const refreshed = await refreshMobileSession();
        if (refreshed?.accessToken) {
          await revoke(refreshed.accessToken).catch(() => {});
        }
      }
    } else if (current?.refreshToken) {
      const refreshed = await refreshMobileSession();
      if (refreshed?.accessToken) {
        await revoke(refreshed.accessToken).catch(() => {});
      }
    }
  } finally {
    await clearMobileTokens();
  }
}

export type MobileGroupProgramType = 'SCHOOL' | 'CORPORATE' | 'COMMUNITY';
export type MobileGroupProgramStatus =
  | 'REQUESTED'
  | 'QUOTED'
  | 'DECLINED'
  | 'ACCEPTED'
  | 'CONVERTED';

export interface MobileGroupProgramSlot {
  id: string;
  slotId: string;
  slotDate: string;
  reservedSeats: number;
  slot?: {
    id: string;
    slotDate: string;
    startTime: string;
    endTime: string;
    experience?: { id: string; titleEn: string; titleTa: string | null };
  };
}

export interface MobileGroupProgramRequest {
  id: string;
  farmId: string;
  farm?: { id: string; name: string; nameTa: string | null; slug: string; city: string | null };
  programType: MobileGroupProgramType;
  preferredStartDate: string;
  preferredEndDate: string;
  estimatedGuests: number;
  requirements: string | null;
  status: MobileGroupProgramStatus | string;
  quotedTotalPaise: number | null;
  quoteExpiresAt?: string | null;
  hostNotes: string | null;
  convertedBookingId: string | null;
  slots?: MobileGroupProgramSlot[];
  convertedBooking?: { id: string; bookingCode: string; status: string; totalPayablePaise: number } | null;
  checkoutBookings?: Array<{ id: string; bookingCode: string; status: string; expiresAt: string | null }>;
  createdAt: string;
  updatedAt: string;
}

export interface MobileLoyaltyLedgerEntry {
  id: string;
  bookingId?: string | null;
  entryType?: string;
  pointsDelta: number;
  description: string;
  createdAt: string;
}

export interface MobileLoyaltyAccount {
  pointsBalance: number;
  lifetimePoints: number;
  tier: string;
  entries?: MobileLoyaltyLedgerEntry[];
  ledger?: MobileLoyaltyLedgerEntry[];
}

export async function fetchCustomerGroupRequests(): Promise<MobileGroupProgramRequest[]> {
  return mobileCustomerRequest<MobileGroupProgramRequest[]>('/customer/group-program-requests');
}

export async function createCustomerGroupRequest(dto: {
  farmId: string;
  programType: MobileGroupProgramType;
  preferredStartDate: string;
  preferredEndDate: string;
  estimatedGuests: number;
  requirements?: string;
}): Promise<MobileGroupProgramRequest> {
  return mobileCustomerRequest<MobileGroupProgramRequest>('/customer/group-program-requests', {
    method: 'POST',
    body: {
      ...dto,
      ...(dto.requirements?.trim() ? { requirements: dto.requirements.trim() } : {}),
    },
  });
}

export async function acceptCustomerGroupQuote(
  requestId: string,
): Promise<MobileGroupProgramRequest> {
  return mobileCustomerRequest<MobileGroupProgramRequest>(
    `/customer/group-program-requests/${encodeURIComponent(requestId)}/accept`,
    { method: 'POST' },
  );
}

export async function declineCustomerGroupQuote(
  requestId: string,
  reason?: string,
): Promise<MobileGroupProgramRequest> {
  return mobileCustomerRequest<MobileGroupProgramRequest>(
    `/customer/group-program-requests/${encodeURIComponent(requestId)}/decline`,
    { method: 'POST', body: reason ? { reason } : {} },
  );
}

export async function checkoutCustomerGroupRequest(
  requestId: string,
  body: {
    idempotencyKey: string;
    provider?: 'SANDBOX' | 'RAZORPAY' | 'OFFLINE';
    guestNotes?: string;
  },
): Promise<{
  idempotentReplay: boolean;
  reusedPendingCheckout?: boolean;
  booking: { id: string; bookingCode: string; status: string; totalPayablePaise: number };
  payment?: { id: string; provider: string; status: string; providerOrderId: string } | null;
  checkout?: Record<string, unknown> | null;
}> {
  return mobileCustomerRequest(
    `/customer/group-program-requests/${encodeURIComponent(requestId)}/checkout`,
    { method: 'POST', body },
  );
}

export async function linkCustomerGroupBooking(
  requestId: string,
  bookingId: string,
): Promise<MobileGroupProgramRequest> {
  return mobileCustomerRequest<MobileGroupProgramRequest>(
    `/customer/group-program-requests/${encodeURIComponent(requestId)}/bookings/${encodeURIComponent(bookingId)}`,
    { method: 'POST' },
  );
}

export async function fetchCustomerLoyaltyAccount(): Promise<MobileLoyaltyAccount> {
  return mobileCustomerRequest<MobileLoyaltyAccount>('/customer/loyalty');
}

export async function requestEmailVerification(email?: string): Promise<{ message?: string }> {
  return mobileCustomerRequest<{ message?: string }>('/auth/email-verification/request', {
    method: 'POST',
    body: email?.trim() ? { email: email.trim() } : {},
    skipRefresh: true,
  });
}

export async function resendEmailVerification(): Promise<{ status?: string; message?: string }> {
  return mobileCustomerRequest<{ status?: string; message?: string }>(
    '/auth/email-verification/resend',
    { method: 'POST' },
  );
}

export async function confirmEmailVerification(token: string): Promise<{ verified?: boolean; message?: string }> {
  return mobileCustomerRequest<{ verified?: boolean; message?: string }>(
    '/auth/email-verification/confirm',
    {
      method: 'POST',
      body: { token: token.trim() },
      skipRefresh: true,
    },
  );
}

export async function requestPasswordReset(email: string): Promise<{ message?: string }> {
  return mobileCustomerRequest<{ message?: string }>('/auth/password-reset/request', {
    method: 'POST',
    body: { email: email.trim() },
    skipRefresh: true,
  });
}

export async function confirmPasswordReset(
  token: string,
  newPassword: string,
): Promise<{ message?: string }> {
  return mobileCustomerRequest<{ message?: string }>('/auth/password-reset/confirm', {
    method: 'POST',
    body: { token: token.trim(), newPassword },
    skipRefresh: true,
  });
}

export async function deleteMobileAccount(payload: {
  confirmText: 'DELETE';
  password?: string;
}): Promise<{ deleted: true }> {
  const result = await mobileCustomerRequest<{ deleted: true }>('/auth/me', {
    method: 'DELETE',
    body: payload,
    skipRefresh: true,
  });
  await clearMobileTokens();
  return result;
}
