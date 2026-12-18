import { PublicAnalyticsEventType, SupportedLocale } from '@ttps/shared';

export interface MobileDistrictItem {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  state: string;
}

export interface MobileFarmCardItem {
  id: string;
  slug: string;
  name: string;
  nameTa: string | null;
  city: string | null;
  villageArea: string | null;
  partnerType: 'NONE' | 'FRANCHISE' | 'INDEPENDENT';
  partnerBrandName: string | null;
  approvedCapacity: number | null;
  hasDining: boolean | null;
  hasFarmStay: boolean | null;
  groupVisitSuitable: boolean | null;
  district: { id: string; code: string; nameEn: string; nameTa: string };
  media: Array<{ id: string; url: string; isCover: boolean }>;
}

export interface MobileFarmDetail extends MobileFarmCardItem {
  story: string | null;
  storyTa: string | null;
  description: string | null;
  descriptionTa: string | null;
  address: string | null;
  taluk: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  roadAccessInfo: string | null;
  parkingInfo: string | null;
  carAccess: boolean | null;
  vanAccess: boolean | null;
  busAccess: boolean | null;
  farmStaySummary: string | null;
  capacityInformationalOnly: boolean;
  publicContactPhone: string | null;
  publicContactWhatsapp: string | null;
  activities: Array<{ id: string; nameEn: string; nameTa: string | null }>;
  facilities: Array<{ id: string; nameEn: string; nameTa: string | null }>;
  foodItems: Array<{ id: string; nameEn: string; nameTa: string | null; mealType: string | null }>;
}

export function getMobileApiBaseUrl(): string {
  return process.env['EXPO_PUBLIC_API_URL'] ?? 'http://127.0.0.1:4000';
}

export function getMobileWebBaseUrl(): string {
  return process.env['EXPO_PUBLIC_WEB_URL'] ?? 'http://127.0.0.1:3000';
}

export function resolveMobileMediaUrl(url: string, baseUrl = getMobileApiBaseUrl()): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${baseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function buildPublicFarmsQueryString(filters: {
  search?: string;
  districtId?: string;
  hasDining?: boolean;
  hasFarmStay?: boolean;
}): string {
  const params = new URLSearchParams();
  if (filters.search?.trim()) params.set('search', filters.search.trim());
  if (filters.districtId) params.set('districtId', filters.districtId);
  if (filters.hasDining) params.set('hasDining', 'true');
  if (filters.hasFarmStay) params.set('hasFarmStay', 'true');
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

export async function fetchMobileDistricts(): Promise<MobileDistrictItem[]> {
  const res = await fetch(`${getMobileApiBaseUrl()}/districts`);
  if (!res.ok) throw new Error('Unable to load live districts');
  return (await res.json()) as MobileDistrictItem[];
}

export async function fetchMobileFarms(filters: {
  search?: string;
  districtId?: string;
  hasDining?: boolean;
  hasFarmStay?: boolean;
}): Promise<MobileFarmCardItem[]> {
  const qs = buildPublicFarmsQueryString(filters);
  const res = await fetch(`${getMobileApiBaseUrl()}/public/farms${qs ? `?${qs}` : ''}`);
  if (!res.ok) throw new Error('Unable to load verified farms');
  const body = (await res.json()) as { items: MobileFarmCardItem[] };
  return body.items;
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

export interface MobileExperienceItem {
  id: string;
  titleEn: string;
  titleTa: string | null;
  pricePerPersonPaise: number;
  durationMinutes: number;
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
  reviews: Array<{ id: string; rating: number; comment: string | null; reviewerName: string }>;
}

export async function fetchMobileFarmAvailability(slug: string): Promise<{
  experiences: MobileExperienceItem[];
  slots: MobileSlotItem[];
  paymentOptions?: MobilePaymentOptions;
}> {
  const res = await fetch(`${getMobileApiBaseUrl()}/public/farms/${encodeURIComponent(slug)}/availability`);
  if (!res.ok) return { experiences: [], slots: [] };
  return (await res.json()) as {
    experiences: MobileExperienceItem[];
    slots: MobileSlotItem[];
    paymentOptions?: MobilePaymentOptions;
  };
}

export async function fetchMobileFarmReviews(slug: string): Promise<MobileReviewsResponse> {
  const res = await fetch(`${getMobileApiBaseUrl()}/public/farms/${encodeURIComponent(slug)}/reviews`);
  if (!res.ok) return { total: 0, averageRating: null, reviews: [] };
  return (await res.json()) as MobileReviewsResponse;
}

export interface MobileBookingItem {
  id: string;
  bookingCode: string;
  status: string;
  guestCount: number;
  totalPayablePaise: number;
  farm: { name: string; nameTa: string | null };
  experience: { titleEn: string; titleTa: string | null };
  slot: { slotDate: string; startTime: string; endTime: string };
  qrPass: { passCode: string; signature: string; status: string } | null;
  review: { id: string } | null;
}

export async function mobileCustomerRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; accessToken?: string | null } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.accessToken) headers['Authorization'] = `Bearer ${options.accessToken}`;
  const res = await fetch(`${getMobileApiBaseUrl()}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (payload as { message?: string } | null)?.message || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return payload as T;
}
