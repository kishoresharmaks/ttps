import {
  CursorPaginationDirection,
  CursorPaginationMeta,
  ExperienceCategory,
  FarmEventCategory,
  FarmEventDto,
  PublicAnalyticsEventType,
  SupportedLocale,
} from '@ttps/shared';

export interface PublicDistrictItem {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  state: string;
}

export interface PublicCatalogueItem {
  id: string;
  category: 'FARM_CATEGORY' | 'ACTIVITY_TAG' | 'FACILITY_PRESET';
  code: string;
  labelEn: string;
  labelTa: string | null;
  imageUrl?: string | null;
}

export interface PublicFarmCardItem {
  id: string;
  slug: string;
  name: string;
  nameTa: string | null;
  city: string | null;
  villageArea: string | null;
  taluk: string | null;
  partnerType: 'NONE' | 'FRANCHISE' | 'INDEPENDENT';
  partnerBrandName: string | null;
  partnerProfile?: {
    businessBrandName: string;
    description: string | null;
    websiteUrl: string | null;
  } | null;
  categoryCode?: string | null;
  category?: { code: string; labelEn: string; labelTa: string | null } | null;
  approvedCapacity: number | null;
  hasDining: boolean | null;
  hasFarmStay: boolean | null;
  groupVisitSuitable: boolean | null;
  district: { id: string; code: string; nameEn: string; nameTa: string };
  media: Array<{ id: string; url: string; isCover: boolean }>;
}

export interface PublicFarmListResponse {
  items: PublicFarmCardItem[];
  pagination: CursorPaginationMeta;
}

export interface PublicFarmDetail {
  id: string;
  slug: string;
  name: string;
  nameTa: string | null;
  story: string | null;
  storyTa: string | null;
  description: string | null;
  descriptionTa: string | null;
  partnerType: 'NONE' | 'FRANCHISE' | 'INDEPENDENT';
  partnerBrandName: string | null;
  partnerProfile?: {
    businessBrandName: string;
    description: string | null;
    websiteUrl: string | null;
  } | null;
  categoryCode?: string | null;
  category?: { code: string; labelEn: string; labelTa: string | null } | null;
  farmerId?: string | null;
  farmerDisplayName: string | null;
  address: string | null;
  villageArea: string | null;
  city: string | null;
  taluk: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  areaAcres: number | null;
  parkingInfo: string | null;
  vehicleCapacity: number | null;
  diningAreaInfo: string | null;
  bathroomCount: number | null;
  toiletCount: number | null;
  restingRoomCount: number | null;
  roadAccessInfo: string | null;
  carAccess: boolean | null;
  vanAccess: boolean | null;
  busAccess: boolean | null;
  groupVisitSuitable: boolean | null;
  hasDining: boolean | null;
  hasFarmStay: boolean | null;
  farmStaySummary: string | null;
  approvedCapacity: number | null;
  capacityInformationalOnly: boolean;
  publicContactPhone: string | null;
  publicContactWhatsapp: string | null;
  district: { id: string; code: string; nameEn: string; nameTa: string; state: string };
  media: Array<{ id: string; url: string; isCover: boolean; sortOrder: number }>;
  activities: Array<{
    id: string;
    nameEn: string;
    nameTa: string | null;
    descriptionEn: string | null;
    descriptionTa: string | null;
    imageUrl?: string | null;
  }>;
  facilities: Array<{
    id: string;
    nameEn: string;
    nameTa: string | null;
    descriptionEn: string | null;
    descriptionTa: string | null;
  }>;
  foodItems: Array<{
    id: string;
    nameEn: string;
    nameTa: string | null;
    descriptionEn: string | null;
    descriptionTa: string | null;
    mealType: string | null;
  }>;
}

export function getPublicApiBaseUrl(): string {
  return (
    process.env['NEXT_PUBLIC_API_URL'] ??
    process.env['API_INTERNAL_URL'] ??
    'http://127.0.0.1:4000'
  );
}

export function resolvePublicMediaUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${getPublicApiBaseUrl()}${url.startsWith('/') ? '' : '/'}${url}`;
}

export async function fetchLiveDistricts(): Promise<PublicDistrictItem[]> {
  try {
    const res = await fetch(`${getPublicApiBaseUrl()}/districts`, { cache: 'no-store' });
    if (!res.ok) return [];
    return (await res.json()) as PublicDistrictItem[];
  } catch {
    return [];
  }
}

export interface PublicFarmerProfile {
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
    groupVisitSuitable: boolean | null;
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

export async function fetchPublicFarmerProfile(
  farmerId: string,
): Promise<PublicFarmerProfile | null> {
  try {
    const res = await fetch(
      `${getPublicApiBaseUrl()}/public/farmers/${encodeURIComponent(farmerId)}`,
      { cache: 'no-store' },
    );
    if (!res.ok) return null;
    return (await res.json()) as PublicFarmerProfile;
  } catch {
    return null;
  }
}

export async function fetchPublicCatalogues(
  category?: 'FARM_CATEGORY' | 'ACTIVITY_TAG' | 'FACILITY_PRESET',
): Promise<PublicCatalogueItem[]> {
  try {
    const res = await fetch(`${getPublicApiBaseUrl()}/public/catalogues`, { cache: 'no-store' });
    if (!res.ok) return [];
    const rows = (await res.json()) as PublicCatalogueItem[];
    return category ? rows.filter((r) => r.category === category) : rows;
  } catch {
    return [];
  }
}

export async function fetchPublicFarms(query: {
  search?: string;
  districtId?: string;
  categoryCode?: string;
  hasDining?: string;
  hasFarmStay?: string;
  groupVisitSuitable?: string;
  cursor?: string;
  direction?: CursorPaginationDirection;
  limit?: number;
}): Promise<PublicFarmListResponse> {
  const params = new URLSearchParams();
  if (query.search?.trim()) params.set('search', query.search.trim());
  if (query.districtId) params.set('districtId', query.districtId);
  if (query.categoryCode) params.set('categoryCode', query.categoryCode);
  if (query.hasDining === 'true') params.set('hasDining', 'true');
  if (query.hasFarmStay === 'true') params.set('hasFarmStay', 'true');
  if (query.groupVisitSuitable === 'true') params.set('groupVisitSuitable', 'true');
  if (query.cursor) {
    params.set('cursor', query.cursor);
    params.set('direction', query.direction === 'prev' ? 'prev' : 'next');
  }
  if (query.limit) params.set('limit', String(query.limit));

  const emptyPagination: CursorPaginationMeta = {
    limit: query.limit ?? 18,
    hasNext: false,
    hasPrev: false,
    nextCursor: null,
    prevCursor: null,
    total: 0,
  };

  try {
    const res = await fetch(`${getPublicApiBaseUrl()}/public/farms?${params.toString()}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      return { items: [], pagination: emptyPagination };
    }
    return (await res.json()) as PublicFarmListResponse;
  } catch {
    return { items: [], pagination: emptyPagination };
  }
}

export async function fetchPublicFarmBySlug(slug: string): Promise<PublicFarmDetail | null> {
  try {
    const res = await fetch(`${getPublicApiBaseUrl()}/public/farms/${encodeURIComponent(slug)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as PublicFarmDetail;
  } catch {
    return null;
  }
}

export function trackPublicAnalyticsEvent(payload: {
  eventType: PublicAnalyticsEventType;
  farmId?: string;
  districtId?: string;
  locale: SupportedLocale;
  searchQuery?: string;
}): void {
  if (typeof window === 'undefined') return;
  const endpoint = `${getPublicApiBaseUrl()}/public/analytics/events`;
  const body = JSON.stringify({ ...payload, platform: 'web' });
  fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => {});
}

export interface PublicExperienceItem {
  id: string;
  titleEn: string;
  titleTa: string | null;
  descriptionEn: string | null;
  descriptionTa: string | null;
  pricePerPersonPaise: number;
  durationMinutes: number;
  minGuests: number;
  maxGuests: number;
  category: ExperienceCategory;
  durationDays: number;
  validFrom: string | null;
  validTo: string | null;
  seasonalNotes: string | null;
}

export interface PublicAvailabilitySlotItem {
  id: string;
  experienceId: string;
  slotDate: string;
  startTime: string;
  endTime: string;
  totalCapacity: number;
  bookedSeats: number;
  remainingSeats: number;
  bookedOnDate?: boolean;
  completedOnDate?: boolean;
  bookable?: boolean;
  status: 'OPEN' | 'FULL' | 'PAUSED' | 'CANCELLED';
}

export interface PublicFarmAvailability {
  farmId: string;
  slug: string;
  approvedCapacity: number | null;
  bookedDates?: string[];
  paymentOptions?: {
    razorpayEnabled: boolean;
    sandboxEnabled: boolean;
    offlineEnabled: boolean;
  };
  commercialTerms?: {
    platformFeePaise: number;
    fullRefundNoticeHours: number;
    partialRefundNoticeHours: number;
    partialRefundBps: number;
  };
  experiences: PublicExperienceItem[];
  slots: PublicAvailabilitySlotItem[];
}

export interface CustomerProfileResponse {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string | null;
  preferredLocale: SupportedLocale;
  emailVerifiedAt: string | null;
  phoneVerifiedAt: string | null;
  createdAt: string;
  phoneEditable: boolean;
}

export interface PublicFarmReviewsResponse {
  total: number;
  averageRating: number | null;
  reviews: Array<{
    id: string;
    rating: number;
    comment: string | null;
    reviewerName: string;
    createdAt: string;
  }>;
}

export async function fetchPublicFarmAvailability(
  slug: string
): Promise<PublicFarmAvailability | null> {
  try {
    const res = await fetch(
      `${getPublicApiBaseUrl()}/public/farms/${encodeURIComponent(slug)}/availability`,
      { cache: 'no-store' }
    );
    if (!res.ok) return null;
    return (await res.json()) as PublicFarmAvailability;
  } catch {
    return null;
  }
}

export async function fetchPublicFarmReviews(slug: string): Promise<PublicFarmReviewsResponse> {
  try {
    const res = await fetch(
      `${getPublicApiBaseUrl()}/public/farms/${encodeURIComponent(slug)}/reviews`,
      { cache: 'no-store' }
    );
    if (!res.ok) return { total: 0, averageRating: null, reviews: [] };
    return (await res.json()) as PublicFarmReviewsResponse;
  } catch {
    return { total: 0, averageRating: null, reviews: [] };
  }
}

const WEB_TOKEN_KEY = 'ttps_customer_tokens';

export interface WebCustomerTokens {
  accessToken: string;
  refreshToken: string;
}

export function readWebCustomerTokens(): WebCustomerTokens | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(WEB_TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WebCustomerTokens>;
    return parsed.accessToken && parsed.refreshToken
      ? { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken }
      : null;
  } catch {
    return null;
  }
}

export const CUSTOMER_AUTH_EVENT = 'ttps-customer-auth-change';

export interface CustomerAuthMeResponse {
  userId: string;
  sessionId: string;
  role: string;
  email?: string | null;
  phone?: string | null;
  fullName?: string | null;
}

export function saveWebCustomerTokens(tokens: WebCustomerTokens): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(WEB_TOKEN_KEY, JSON.stringify(tokens));
  window.dispatchEvent(new Event(CUSTOMER_AUTH_EVENT));
}

export function clearWebCustomerTokens(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(WEB_TOKEN_KEY);
  window.dispatchEvent(new Event(CUSTOMER_AUTH_EVENT));
}

export async function fetchCustomerMe(accessToken: string): Promise<CustomerAuthMeResponse | null> {
  try {
    return await customerApiRequest<CustomerAuthMeResponse>('/auth/me', { accessToken });
  } catch {
    return null;
  }
}

export async function fetchCustomerProfile(accessToken: string): Promise<CustomerProfileResponse> {
  return customerApiRequest<CustomerProfileResponse>('/customer/profile', { accessToken });
}

export async function updateCustomerProfile(
  accessToken: string,
  body: { fullName: string; preferredLocale: SupportedLocale }
): Promise<CustomerProfileResponse> {
  return customerApiRequest<CustomerProfileResponse>('/customer/profile', {
    method: 'PATCH',
    accessToken,
    body,
  });
}

export async function requestCustomerEmailVerification(email: string): Promise<{ delivered: boolean }> {
  return customerApiRequest<{ delivered: boolean }>('/auth/email-verification/request', {
    method: 'POST',
    body: { email },
  });
}

export async function resendCustomerEmailVerification(
  accessToken: string,
): Promise<{ delivered: boolean }> {
  return customerApiRequest<{ delivered: boolean }>('/auth/email-verification/resend', {
    method: 'POST',
    accessToken,
  });
}

export async function confirmCustomerEmailVerification(
  token: string,
): Promise<{ verified: boolean }> {
  return customerApiRequest<{ verified: boolean }>('/auth/email-verification/confirm', {
    method: 'POST',
    body: { token },
  });
}

export async function requestCustomerPhoneChangeOtp(
  accessToken: string,
  phone: string,
): Promise<{ sent: boolean; expiresInMinutes?: number }> {
  return customerApiRequest<{ sent: boolean; expiresInMinutes?: number }>(
    '/customer/profile/phone/request-otp',
    {
      method: 'POST',
      accessToken,
      body: { phone },
    },
  );
}

export async function verifyCustomerPhoneChangeOtp(
  accessToken: string,
  body: { phone: string; otp: string },
): Promise<CustomerProfileResponse> {
  return customerApiRequest<CustomerProfileResponse>('/customer/profile/phone/verify', {
    method: 'POST',
    accessToken,
    body,
  });
}

export interface RazorpayCheckoutSessionResponse {
  mode: 'RAZORPAY';
  keyId: string;
  orderId: string;
  amountPaise: number;
  currency: string;
  bookingCode: string;
  expiresAt: string | null;
}

export async function fetchRazorpayCheckoutSession(
  accessToken: string,
  bookingId: string,
): Promise<RazorpayCheckoutSessionResponse> {
  return customerApiRequest<RazorpayCheckoutSessionResponse>(
    `/customer/bookings/${bookingId}/razorpay/checkout`,
    {
      method: 'POST',
      accessToken,
    },
  );
}

export async function verifyRazorpayBookingPayment(
  accessToken: string,
  bookingId: string,
  body: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  },
): Promise<{
  booking: {
    id: string;
    bookingCode: string;
    status: string;
    expiresAt?: string | null;
    totalPayablePaise: number;
  };
  qrPass: { passCode: string; signature: string; status: string } | null;
}> {
  return customerApiRequest(`/customer/bookings/${bookingId}/razorpay/verify`, {
    method: 'POST',
    accessToken,
    body,
  });
}

export function resolveSafeCustomerRedirectPath(
  candidate: string | null | undefined,
  locale: string
): string {
  const fallback = `/${locale}`;
  if (!candidate) return fallback;
  const trimmed = candidate.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    trimmed.includes(':')
  ) {
    return fallback;
  }
  return trimmed;
}

export async function logoutCustomerSession(accessToken: string): Promise<void> {
  try {
    await customerApiRequest('/auth/logout', { method: 'POST', accessToken });
  } catch {
    // Ignore transport failure when revoking session locally
  } finally {
    clearWebCustomerTokens();
  }
}

let inflightCustomerRefresh: Promise<WebCustomerTokens | null> | null = null;

async function refreshCustomerSession(): Promise<WebCustomerTokens | null> {
  if (typeof window === 'undefined') return null;
  if (inflightCustomerRefresh) return inflightCustomerRefresh;

  inflightCustomerRefresh = (async () => {
    const current = readWebCustomerTokens();
    if (!current?.refreshToken) return null;
    try {
      const res = await fetch(`${getPublicApiBaseUrl()}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });
      if (!res.ok) {
        clearWebCustomerTokens();
        return null;
      }
      const data = (await res.json()) as Partial<WebCustomerTokens>;
      if (!data.accessToken || !data.refreshToken) {
        clearWebCustomerTokens();
        return null;
      }
      const next: WebCustomerTokens = {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
      };
      saveWebCustomerTokens(next);
      return next;
    } catch {
      return null;
    } finally {
      inflightCustomerRefresh = null;
    }
  })();

  return inflightCustomerRefresh;
}

export interface CustomerApiError extends Error {
  status?: number;
  code?: string;
  details?: Record<string, unknown>;
}

export async function customerApiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    accessToken?: string | null;
  } = {}
): Promise<T> {
  const sendRequest = (bearer: string | null | undefined) => {
    const headers: Record<string, string> = {};
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (bearer) headers['Authorization'] = `Bearer ${bearer}`;
    return fetch(`${getPublicApiBaseUrl()}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  };

  let res = await sendRequest(options.accessToken);
  if (
    res.status === 401 &&
    options.accessToken &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/refresh')
  ) {
    const rotated = await refreshCustomerSession();
    if (rotated?.accessToken) {
      res = await sendRequest(rotated.accessToken);
    }
  }

  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && options.accessToken) {
      clearWebCustomerTokens();
    }
    const errObj = (payload ?? {}) as {
      message?: string;
      code?: string;
      details?: Record<string, unknown>;
    };
    const err = new Error(errObj.message || `Request failed (${res.status})`) as CustomerApiError;
    err.status = res.status;
    err.code = errObj.code;
    err.details = errObj.details;
    throw err;
  }
  return payload as T;
}

export interface PublicEventDetail {
  id: string;
  farmId: string;
  titleEn: string;
  titleTa: string | null;
  descriptionEn: string;
  descriptionTa: string | null;
  category: string;
  eventDate: string;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  entryFeePaise: number | null;
  maxCapacity: number | null;
  highlights: string | null;
  imageUrl: string | null;
  showContact: boolean;
  status: string;
  farm: {
    id: string;
    slug: string;
    name: string;
    nameTa: string | null;
    city: string | null;
    villageArea: string | null;
    farmerUserId: string;
    publicContactPhone: string | null;
    publicContactWhatsapp: string | null;
    coverUrl: string | null;
    district: { id: string; code: string; nameEn: string; nameTa: string; stateName?: string };
  };
}

export async function fetchPublicEventById(eventId: string): Promise<PublicEventDetail | null> {
  try {
    const res = await fetch(
      `${getPublicApiBaseUrl()}/public/events/${encodeURIComponent(eventId)}`,
      { cache: 'no-store' },
    );
    if (!res.ok) return null;
    return (await res.json()) as PublicEventDetail;
  } catch {
    return null;
  }
}

export async function fetchPublicEvents(params?: {
  districtId?: string;
  farmId?: string;
  category?: FarmEventCategory;
  limit?: number;
}): Promise<FarmEventDto[]> {
  const sp = new URLSearchParams();
  if (params?.districtId) sp.set('districtId', params.districtId);
  if (params?.farmId) sp.set('farmId', params.farmId);
  if (params?.category) sp.set('category', params.category);
  if (params?.limit) sp.set('limit', String(params.limit));
  const qs = sp.toString();
  try {
    const res = await fetch(`${getPublicApiBaseUrl()}/public/events${qs ? `?${qs}` : ''}`, {
      cache: 'no-store',
    });
    if (!res.ok) return [];
    return (await res.json()) as FarmEventDto[];
  } catch {
    return [];
  }
}
