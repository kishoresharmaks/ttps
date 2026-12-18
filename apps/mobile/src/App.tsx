import {
  SUPPORTED_LOCALES,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { getMobileAppMetadata } from './app-info';
import {
  MobileBookingItem,
  MobileDistrictItem,
  MobileExperienceItem,
  MobileFarmCardItem,
  MobileFarmDetail,
  MobilePaymentOptions,
  MobileReviewsResponse,
  MobileSlotItem,
  buildGoogleMapsDirectionsUrl,
  buildPhoneCallUrl,
  buildWhatsAppUrl,
  fetchMobileDistricts,
  fetchMobileFarmAvailability,
  fetchMobileFarmBySlug,
  fetchMobileFarmReviews,
  fetchMobileFarms,
  getMobileWebBaseUrl,
  mobileCustomerRequest,
  resolveMobileMediaUrl,
  trackMobileEvent,
} from './mobile-api';

function isMobileSlotBookable(s: MobileSlotItem): boolean {
  if (typeof s.bookable === 'boolean') return s.bookable;
  return !s.bookedOnDate && s.status === 'OPEN' && s.remainingSeats > 0;
}

export default function App() {
  const [locale, setLocale] = useState<SupportedLocale>('en');
  const [tab, setTab] = useState<'discover' | 'bookings' | 'plans'>('discover');
  const info = getMobileAppMetadata(locale);
  const t = getTranslations(locale);

  const [districts, setDistricts] = useState<MobileDistrictItem[]>([]);
  const [farms, setFarms] = useState<MobileFarmCardItem[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [farmDetail, setFarmDetail] = useState<MobileFarmDetail | null>(null);
  const [experiences, setExperiences] = useState<MobileExperienceItem[]>([]);
  const [slots, setSlots] = useState<MobileSlotItem[]>([]);
  const [paymentOptions, setPaymentOptions] = useState<MobilePaymentOptions | null>(null);
  const [reviewsData, setReviewsData] = useState<MobileReviewsResponse>({
    total: 0,
    averageRating: null,
    reviews: [],
  });
  const attemptKeyRef = useRef<{ sig: string; key: string } | null>(null);

  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [guestCount, setGuestCount] = useState('1');
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'RAZORPAY' | 'SANDBOX' | 'OFFLINE'>('RAZORPAY');
  const [myBookings, setMyBookings] = useState<MobileBookingItem[]>([]);
  const [myTrips, setMyTrips] = useState<Array<{ id: string; title: string; stops: Array<{ id: string; farm: { name: string } }> }>>([]);
  const [myGroupRequests, setMyGroupRequests] = useState<Array<{ id: string; farmId: string; programType: string; status: string; preferredStartDate: string; preferredEndDate: string; estimatedGuests: number; quotedTotalPaise: number | null }>>([]);
  const [loyaltyPoints, setLoyaltyPoints] = useState<{ pointsBalance: number; lifetimePoints: number; tier: string; entries?: Array<{ id: string; description: string; pointsDelta: number }> } | null>(null);
  const [newTripTitle, setNewTripTitle] = useState('');
  const [activeTripId, setActiveTripId] = useState('');
  const [tripFarmId, setTripFarmId] = useState('');
  const [groupFarmId, setGroupFarmId] = useState('');
  const [groupProgramType, setGroupProgramType] = useState<'SCHOOL' | 'CORPORATE' | 'COMMUNITY'>('SCHOOL');
  const [groupStartDate, setGroupStartDate] = useState('');
  const [groupEndDate, setGroupEndDate] = useState('');
  const [groupGuests, setGroupGuests] = useState('');
  const [groupRequirements, setGroupRequirements] = useState('');
  const [groupBookingIds, setGroupBookingIds] = useState<Record<string, string>>({});

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDistrictId, setSelectedDistrictId] = useState<string>('');
  const [hasDining, setHasDining] = useState(false);
  const [hasFarmStay, setHasFarmStay] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const availablePaymentMethods = [
    ...(paymentOptions?.razorpayEnabled ? (['RAZORPAY'] as const) : []),
    ...(paymentOptions?.sandboxEnabled ? (['SANDBOX'] as const) : []),
    ...(paymentOptions?.offlineEnabled ? (['OFFLINE'] as const) : []),
  ];
  const activePaymentMethod = availablePaymentMethods.includes(selectedPaymentMethod)
    ? selectedPaymentMethod
    : availablePaymentMethods[0] ?? null;

  async function loadCatalog(recordSearchEvent: boolean) {
    setLoading(true);
    setErrorMsg(null);
    if (recordSearchEvent && (searchQuery.trim() || selectedDistrictId)) {
      trackMobileEvent({
        eventType: 'search',
        locale,
        searchQuery: searchQuery.trim() || undefined,
        districtId: selectedDistrictId || undefined,
      });
    }
    try {
      const [distRows, farmRows] = await Promise.all([
        fetchMobileDistricts(),
        fetchMobileFarms({
          search: searchQuery,
          districtId: selectedDistrictId || undefined,
          hasDining,
          hasFarmStay,
        }),
      ]);
      setDistricts(distRows);
      setFarms(farmRows);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([fetchMobileDistricts(), fetchMobileFarms({})])
      .then(([distRows, farmRows]) => {
        if (!active) return;
        setDistricts(distRows);
        setFarms(farmRows);
      })
      .catch(() => {
        if (active) setErrorMsg('Connect EXPO_PUBLIC_API_URL to browse live farms.');
      });
    return () => {
      active = false;
    };
  }, []);

  async function loadMyBookings(token = customerToken) {
    if (!token) return;
    try {
      const res = await mobileCustomerRequest<{ items: MobileBookingItem[] }>(
        '/customer/bookings?limit=50',
        { accessToken: token }
      );
      setMyBookings(res.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load bookings');
    }
  }

  async function loadPhase3(token = customerToken) {
    if (!token) return;
    const [trips, groups, loyalty] = await Promise.all([
      mobileCustomerRequest<typeof myTrips>('/customer/trips', { accessToken: token }),
      mobileCustomerRequest<typeof myGroupRequests>('/customer/group-program-requests', { accessToken: token }),
      mobileCustomerRequest<NonNullable<typeof loyaltyPoints>>('/customer/loyalty', { accessToken: token }),
    ]);
    setMyTrips(trips);
    setMyGroupRequests(groups);
    setLoyaltyPoints(loyalty);
    setActiveTripId((current) => current || trips[0]?.id || '');
    setTripFarmId((current) => current || farms[0]?.id || '');
    setGroupFarmId((current) => current || farms.find((farm) => farm.groupVisitSuitable)?.id || '');
  }

  async function runPhase3Action(action: () => Promise<unknown>, success: string) {
    if (!customerToken) return;
    setLoading(true); setErrorMsg(null); setStatusMsg(null);
    try {
      await action();
      await loadPhase3(customerToken);
      setStatusMsg(success);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update your plans');
    } finally { setLoading(false); }
  }

  async function createMobileTrip() {
    await runPhase3Action(async () => {
      const trip = await mobileCustomerRequest<{ id: string }>('/customer/trips', { method: 'POST', accessToken: customerToken, body: { title: newTripTitle.trim() } });
      setActiveTripId(trip.id); setNewTripTitle('');
    }, 'Trip created.');
  }

  async function addMobileTripFarm() {
    if (!activeTripId || !tripFarmId) return;
    await runPhase3Action(() => mobileCustomerRequest(`/customer/trips/${activeTripId}/stops`, { method: 'POST', accessToken: customerToken, body: { farmId: tripFarmId } }), 'Farm added to trip.');
  }

  async function createMobileGroupRequest() {
    await runPhase3Action(() => mobileCustomerRequest('/customer/group-program-requests', { method: 'POST', accessToken: customerToken, body: {
      farmId: groupFarmId, programType: groupProgramType, preferredStartDate: groupStartDate,
      preferredEndDate: groupEndDate, estimatedGuests: Number(groupGuests), requirements: groupRequirements.trim() || undefined,
    } }), 'Group visit request sent.');
  }

  async function handleCustomerLogin() {
    setErrorMsg(null);
    setStatusMsg(null);
    setLoading(true);
    try {
      const res = await mobileCustomerRequest<{ accessToken: string }>('/auth/login', {
        method: 'POST',
        body: { identifier: authEmail.trim(), password: authPassword },
      });
      setCustomerToken(res.accessToken);
      setStatusMsg('Signed in as Customer.');
      await loadMyBookings(res.accessToken);
      await loadPhase3(res.accessToken);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  }

  async function openFarm(slug: string) {
    setSelectedSlug(slug);
    setFarmDetail(null);
    setLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const [detail, avail, revs] = await Promise.all([
        fetchMobileFarmBySlug(slug),
        fetchMobileFarmAvailability(slug),
        fetchMobileFarmReviews(slug),
      ]);
      setFarmDetail(detail);
      setExperiences(avail.experiences);
      setSlots(avail.slots);
      setPaymentOptions(avail.paymentOptions ?? null);
      const firstOpen = avail.slots.find((s) => isMobileSlotBookable(s));
      setSelectedSlotId(firstOpen?.id ?? '');
      setReviewsData(revs);
      trackMobileEvent({
        eventType: 'farm_profile_viewed',
        farmId: detail.id,
        districtId: detail.district.id,
        locale,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to open farm details');
    } finally {
      setLoading(false);
    }
  }

  async function handleMobileReserve() {
    if (!customerToken || !farmDetail || !selectedSlotId) return;
    const slot = slots.find((s) => s.id === selectedSlotId);
    if (!slot || !isMobileSlotBookable(slot)) return;
    const activeProvider = activePaymentMethod;
    if (!activeProvider) {
      setErrorMsg('Online booking payments are currently unavailable in this environment.');
      return;
    }

    const parsedGuests = Math.max(1, Number(guestCount) || 1);
    const sig = `${farmDetail.id}:${slot.id}:${parsedGuests}:${activeProvider}`;
    if (!attemptKeyRef.current || attemptKeyRef.current.sig !== sig) {
      const rand =
        typeof globalThis.crypto?.randomUUID === 'function'
          ? globalThis.crypto.randomUUID()
          : `mob-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      attemptKeyRef.current = { sig, key: rand };
    }

    setLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const created = await mobileCustomerRequest<{ booking: { id: string; bookingCode: string; status: string; totalPayablePaise: number } }>(
        '/customer/bookings',
        {
          method: 'POST',
          accessToken: customerToken,
          body: {
            farmId: farmDetail.id,
            experienceId: slot.experienceId,
            slotId: slot.id,
            guestCount: parsedGuests,
            idempotencyKey: attemptKeyRef.current.key,
            provider: activeProvider,
          },
        }
      );
      attemptKeyRef.current = null;
      if (activeProvider === 'OFFLINE') {
        setStatusMsg(`Reservation ${created.booking.bookingCode} confirmed. Payment of ₹${(created.booking.totalPayablePaise / 100).toFixed(2)} is due at the farm by cash or Farm UPI.`);
      } else if (activeProvider === 'SANDBOX') {
        await mobileCustomerRequest(`/customer/bookings/${created.booking.id}/pay-sandbox`, {
          method: 'POST',
          accessToken: customerToken,
          body: { outcome: 'CAPTURED' },
        });
        setStatusMsg(`Booking ${created.booking.bookingCode} confirmed with QR Pass!`);
      } else {
        setStatusMsg(
          `Hold ${created.booking.bookingCode} created for 15 minutes. Complete Razorpay checkout on web bookings.`,
        );
        await Linking.openURL(`${getMobileWebBaseUrl()}/${locale}/bookings`).catch(() => {});
      }
      await loadMyBookings(customerToken);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Booking failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleMobileCancel(bookingId: string) {
    if (!customerToken) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      await mobileCustomerRequest(`/customer/bookings/${bookingId}/cancel`, {
        method: 'POST',
        accessToken: customerToken,
        body: { reason: 'Cancelled via TTPS mobile app' },
      });
      setStatusMsg('Booking cancelled.');
      await loadMyBookings(customerToken);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cancel failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleShare(farm: MobileFarmDetail) {
    const farmName = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
    trackMobileEvent({
      eventType: 'share_clicked',
      farmId: farm.id,
      districtId: farm.district.id,
      locale,
    });
    await Share.share({
      message: `${farmName} — ${pickBilingualText(
        { en: farm.district.nameEn, ta: farm.district.nameTa },
        locale
      )}`,
      title: farmName,
    }).catch(() => {});
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.badge}>{t.mobile.badge}</Text>
          <Text style={styles.title}>{t.mobile.title}</Text>
        </View>
        <View style={styles.switcherRow}>
          {SUPPORTED_LOCALES.map((loc) => {
            const active = loc === locale;
            return (
              <Pressable
                key={loc}
                onPress={() => setLocale(loc)}
                style={[styles.langButton, active ? styles.langButtonActive : undefined]}
              >
                <Text style={[styles.langText, active ? styles.langTextActive : undefined]}>
                  {t.common.languages[loc]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.tabRow}>
        <Pressable
          onPress={() => setTab('discover')}
          style={[styles.pill, tab === 'discover' ? styles.pillActive : undefined]}
        >
          <Text style={[styles.pillText, tab === 'discover' ? styles.pillTextActive : undefined]}>
            Discover Farms
          </Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setTab('bookings');
            if (customerToken) void loadMyBookings(customerToken);
          }}
          style={[styles.pill, tab === 'bookings' ? styles.pillActive : undefined]}
        >
          <Text style={[styles.pillText, tab === 'bookings' ? styles.pillTextActive : undefined]}>
            My Bookings
          </Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setTab('plans');
            if (customerToken) void loadPhase3(customerToken);
          }}
          style={[styles.pill, tab === 'plans' ? styles.pillActive : undefined]}
        >
          <Text style={[styles.pillText, tab === 'plans' ? styles.pillTextActive : undefined]}>Trips & Points</Text>
        </Pressable>
      </View>

      {statusMsg && <Text style={styles.successText}>{statusMsg}</Text>}
      {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}

      {tab === 'bookings' && (
        <View style={styles.catalogContainer}>
          {!customerToken ? (
            <View style={styles.searchCard}>
              <Text style={styles.sectionHeading}>Customer Sign In</Text>
              <TextInput
                value={authEmail}
                onChangeText={setAuthEmail}
                placeholder="Customer Email"
                style={styles.input}
              />
              <TextInput
                value={authPassword}
                onChangeText={setAuthPassword}
                placeholder="Password"
                secureTextEntry
                style={styles.input}
              />
              <Pressable onPress={handleCustomerLogin} style={styles.primaryAction}>
                <Text style={styles.primaryActionText}>Sign In</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.catalogContainer}>
              {myBookings.length === 0 && (
                <Text style={styles.emptyText}>No bookings yet.</Text>
              )}
              {myBookings.map((b) => (
                <View key={b.id} style={styles.card}>
                  <Text style={styles.farmName}>
                    {pickBilingualText({ en: b.farm.name, ta: b.farm.nameTa }, locale)}
                  </Text>
                  <Text style={styles.farmMeta}>
                    {b.bookingCode} · {b.status} · ₹{(b.totalPayablePaise / 100).toFixed(2)}
                  </Text>
                  <Text style={styles.infoSub}>
                    {b.slot.slotDate.slice(0, 10)} {b.slot.startTime}–{b.slot.endTime} ·{' '}
                    {b.guestCount} guest(s)
                  </Text>
                  {b.qrPass && (
                    <Text style={styles.infoTitle}>
                      QR Pass: {b.qrPass.passCode} ({b.qrPass.status})
                    </Text>
                  )}
                  {b.status === 'ARRIVAL_RESERVED' && (
                    <Text style={styles.infoSub}>Reservation confirmed · Payment due at farm on arrival (cash or Farm UPI).</Text>
                  )}
                  {(b.status === 'PENDING_PAYMENT' || b.status === 'ARRIVAL_RESERVED' || b.status === 'CONFIRMED') && (
                    <Pressable
                      onPress={() => handleMobileCancel(b.id)}
                      style={styles.secondaryAction}
                    >
                      <Text style={styles.secondaryActionText}>Cancel Booking</Text>
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
          )}
        </View>
      )}

      {tab === 'plans' && (!customerToken ? (
        <View style={styles.searchCard}>
          <Text style={styles.sectionHeading}>Sign in to use Trips & Points</Text>
          <Text style={styles.infoSub}>Use My Bookings to sign in or create your customer account.</Text>
          <Pressable onPress={() => setTab('bookings')} style={styles.primaryAction}><Text style={styles.primaryActionText}>Go to My Bookings sign in</Text></Pressable>
        </View>
      ) : (
        <View style={styles.catalogContainer}>
          <View style={styles.card}>
            <Text style={styles.sectionHeading}>Plan a multi-farm trip</Text>
            <Text style={styles.infoSub}>Planning only; adding a farm does not reserve a visit slot.</Text>
            <TextInput value={newTripTitle} onChangeText={setNewTripTitle} placeholder="Trip name" style={styles.input} />
            <Pressable disabled={loading || newTripTitle.trim().length < 2} onPress={() => void createMobileTrip()} style={styles.primaryAction}><Text style={styles.primaryActionText}>Create trip</Text></Pressable>
            {myTrips.length > 0 && <>
              <View style={styles.filterRow}>{myTrips.map((trip) => <Pressable key={trip.id} onPress={() => setActiveTripId(trip.id)} style={[styles.pill, activeTripId === trip.id ? styles.pillActive : undefined]}><Text style={[styles.pillText, activeTripId === trip.id ? styles.pillTextActive : undefined]}>{trip.title}</Text></Pressable>)}</View>
              <Text style={styles.infoSub}>Choose a farm to add</Text><View style={styles.filterRow}>{farms.map((farm) => <Pressable key={farm.id} onPress={() => setTripFarmId(farm.id)} style={[styles.pill, tripFarmId === farm.id ? styles.pillActive : undefined]}><Text style={[styles.pillText, tripFarmId === farm.id ? styles.pillTextActive : undefined]}>{farm.name}</Text></Pressable>)}</View><Pressable disabled={loading || !tripFarmId} onPress={() => void addMobileTripFarm()} style={styles.secondaryAction}><Text style={styles.secondaryActionText}>Add farm</Text></Pressable>
              {myTrips.filter((trip) => trip.id === activeTripId).flatMap((trip) => trip.stops.map((stop, index) => <View key={stop.id} style={styles.infoBox}><Text style={styles.infoTitle}>{index + 1}. {stop.farm.name}</Text><View style={styles.filterRow}><Pressable disabled={loading || index === 0} onPress={() => { const order = [...trip.stops]; [order[index - 1], order[index]] = [order[index]!, order[index - 1]!]; void runPhase3Action(() => mobileCustomerRequest(`/customer/trips/${trip.id}/reorder`, { method: 'POST', accessToken: customerToken, body: { stopIds: order.map((row) => row.id) } }), 'Trip order updated.'); }} style={styles.pill}><Text style={styles.pillText}>Move earlier</Text></Pressable><Pressable disabled={loading || index === trip.stops.length - 1} onPress={() => { const order = [...trip.stops]; [order[index], order[index + 1]] = [order[index + 1]!, order[index]!]; void runPhase3Action(() => mobileCustomerRequest(`/customer/trips/${trip.id}/reorder`, { method: 'POST', accessToken: customerToken, body: { stopIds: order.map((row) => row.id) } }), 'Trip order updated.'); }} style={styles.pill}><Text style={styles.pillText}>Move later</Text></Pressable></View></View>))}
            </>}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionHeading}>Request a group visit</Text>
            <Text style={styles.infoSub}>The request is not a confirmed booking. The host will review and send a quote.</Text>
            <Text style={styles.infoSub}>Farm</Text><View style={styles.filterRow}>{farms.filter((farm) => farm.groupVisitSuitable).map((farm) => <Pressable key={farm.id} onPress={() => setGroupFarmId(farm.id)} style={[styles.pill, groupFarmId === farm.id ? styles.pillActive : undefined]}><Text style={[styles.pillText, groupFarmId === farm.id ? styles.pillTextActive : undefined]}>{farm.name}</Text></Pressable>)}</View>
            <Text style={styles.infoSub}>Program type</Text><View style={styles.filterRow}>{(['SCHOOL', 'CORPORATE', 'COMMUNITY'] as const).map((type) => <Pressable key={type} onPress={() => setGroupProgramType(type)} style={[styles.pill, groupProgramType === type ? styles.pillActive : undefined]}><Text style={[styles.pillText, groupProgramType === type ? styles.pillTextActive : undefined]}>{type}</Text></Pressable>)}</View>
            <TextInput accessibilityLabel="Preferred start date" placeholder="Start date (YYYY-MM-DD)" value={groupStartDate} onChangeText={setGroupStartDate} style={styles.input} />
            <TextInput accessibilityLabel="Preferred end date" placeholder="End date (YYYY-MM-DD)" value={groupEndDate} onChangeText={setGroupEndDate} style={styles.input} />
            <TextInput accessibilityLabel="Estimated guests" placeholder="Estimated guests" keyboardType="numeric" value={groupGuests} onChangeText={setGroupGuests} style={styles.input} />
            <TextInput accessibilityLabel="Group requirements" placeholder="Requirements (optional)" value={groupRequirements} onChangeText={setGroupRequirements} style={styles.input} />
            <Pressable disabled={loading || !groupFarmId || !groupStartDate || !groupEndDate || !groupGuests} onPress={() => void createMobileGroupRequest()} style={styles.primaryAction}><Text style={styles.primaryActionText}>Send request</Text></Pressable>
            {myGroupRequests.map((group) => <View key={group.id} style={styles.infoBox}><Text style={styles.infoTitle}>{farms.find((farm) => farm.id === group.farmId)?.name ?? 'Farm'} · {group.programType} · {group.status}</Text><Text style={styles.infoSub}>{group.preferredStartDate.slice(0, 10)} – {group.preferredEndDate.slice(0, 10)} · {group.estimatedGuests} guests{group.quotedTotalPaise !== null ? ` · Quote ₹${(group.quotedTotalPaise / 100).toFixed(2)}` : ''}</Text>
              {group.status === 'QUOTED' && <Pressable disabled={loading} onPress={() => void runPhase3Action(() => mobileCustomerRequest(`/customer/group-program-requests/${group.id}/accept`, { method: 'POST', accessToken: customerToken }), 'Quote accepted. Complete the matching paid booking to confirm.')} style={styles.secondaryAction}><Text style={styles.secondaryActionText}>Accept quote</Text></Pressable>}
              {group.status === 'ACCEPTED' && <><Text style={styles.infoSub}>Select a confirmed paid booking</Text>{myBookings.filter((booking) => ['CONFIRMED', 'CHECKED_IN', 'COMPLETED'].includes(booking.status)).map((booking) => <Pressable key={booking.id} onPress={() => setGroupBookingIds((current) => ({ ...current, [group.id]: booking.id }))} style={[styles.pill, groupBookingIds[group.id] === booking.id ? styles.pillActive : undefined]}><Text style={[styles.pillText, groupBookingIds[group.id] === booking.id ? styles.pillTextActive : undefined]}>{booking.bookingCode} · {booking.farm.name}</Text></Pressable>)}<Pressable disabled={loading || !groupBookingIds[group.id]} onPress={() => void runPhase3Action(() => mobileCustomerRequest(`/customer/group-program-requests/${group.id}/bookings/${groupBookingIds[group.id]}`, { method: 'POST', accessToken: customerToken }), 'Paid booking linked.')} style={styles.secondaryAction}><Text style={styles.secondaryActionText}>Link paid booking</Text></Pressable></>}
            </View>)}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionHeading}>Visit points</Text>
            <Text style={styles.farmMeta}>Available: {loyaltyPoints?.pointsBalance ?? 0} · Lifetime: {loyaltyPoints?.lifetimePoints ?? 0} · {loyaltyPoints?.tier ?? 'EXPLORER'}</Text>
            <Text style={styles.infoSub}>Points are credited after a completed verified visit when configured. Default: 0 points per ₹100.</Text>
            {loyaltyPoints?.entries?.map((entry) => <Text key={entry.id} style={styles.listItem}>{entry.description} · {entry.pointsDelta > 0 ? '+' : ''}{entry.pointsDelta}</Text>)}
          </View>
        </View>
      ))}

      {tab === 'discover' && selectedSlug && (
        <View style={styles.detailContainer}>
          <Pressable
            onPress={() => {
              setSelectedSlug(null);
              setFarmDetail(null);
            }}
            style={styles.backButton}
          >
            <Text style={styles.backText}>← {t.web.discoverTitle}</Text>
          </Pressable>

          {loading && !farmDetail && <ActivityIndicator color="#244B35" />}

          {farmDetail && (
            <View style={styles.card}>
              <Text style={styles.farmName}>
                {pickBilingualText({ en: farmDetail.name, ta: farmDetail.nameTa }, locale)}
              </Text>
              <Text style={styles.farmMeta}>
                {farmDetail.city ? `${farmDetail.city}, ` : ''}
                {pickBilingualText(
                  { en: farmDetail.district.nameEn, ta: farmDetail.district.nameTa },
                  locale
                )}
              </Text>

              {farmDetail.partnerType === 'INDEPENDENT' && farmDetail.partnerBrandName ? (
                <Text style={styles.partnerBadge}>{farmDetail.partnerBrandName}</Text>
              ) : farmDetail.partnerType === 'FRANCHISE' ? (
                <Text style={styles.partnerBadge}>
                  {farmDetail.partnerBrandName || 'TTPS Franchise'}
                </Text>
              ) : null}

              {farmDetail.media[0] && (
                <Image
                  source={{ uri: resolveMobileMediaUrl(farmDetail.media[0].url) }}
                  style={styles.heroImage}
                />
              )}

              <Text style={styles.bodyText}>
                {pickBilingualText(
                  { en: farmDetail.description, ta: farmDetail.descriptionTa },
                  locale
                ) || t.mobile.subtitle}
              </Text>

              {farmDetail.approvedCapacity !== null && (
                <View style={styles.infoBox}>
                  <Text style={styles.infoTitle}>
                    Admin-Approved Capacity: {farmDetail.approvedCapacity}
                  </Text>
                  <Text style={styles.infoSub}>{t.web.capacityNotice}</Text>
                </View>
              )}

              <View style={styles.actionsWrap}>
                {farmDetail.publicContactPhone && (
                  <Pressable
                    onPress={() => {
                      trackMobileEvent({
                        eventType: 'call_clicked',
                        farmId: farmDetail.id,
                        districtId: farmDetail.district.id,
                        locale,
                      });
                      Linking.openURL(buildPhoneCallUrl(farmDetail.publicContactPhone!));
                    }}
                    style={styles.primaryAction}
                  >
                    <Text style={styles.primaryActionText}>{t.web.callAction}</Text>
                  </Pressable>
                )}

                {farmDetail.publicContactWhatsapp && (
                  <Pressable
                    onPress={() => {
                      trackMobileEvent({
                        eventType: 'whatsapp_clicked',
                        farmId: farmDetail.id,
                        districtId: farmDetail.district.id,
                        locale,
                      });
                      Linking.openURL(buildWhatsAppUrl(farmDetail.publicContactWhatsapp!));
                    }}
                    style={styles.secondaryAction}
                  >
                    <Text style={styles.secondaryActionText}>{t.web.whatsappAction}</Text>
                  </Pressable>
                )}

                {farmDetail.latitude !== null && farmDetail.longitude !== null && (
                  <Pressable
                    onPress={() => {
                      trackMobileEvent({
                        eventType: 'directions_clicked',
                        farmId: farmDetail.id,
                        districtId: farmDetail.district.id,
                        locale,
                      });
                      Linking.openURL(
                        buildGoogleMapsDirectionsUrl(farmDetail.latitude!, farmDetail.longitude!)
                      );
                    }}
                    style={styles.secondaryAction}
                  >
                    <Text style={styles.secondaryActionText}>{t.web.directionsAction}</Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={() => handleShare(farmDetail)}
                  style={styles.secondaryAction}
                >
                  <Text style={styles.secondaryActionText}>{t.web.shareAction}</Text>
                </Pressable>
              </View>

              {experiences.length > 0 && (
                <View style={styles.listBlock}>
                  <Text style={styles.sectionHeading}>Experiences & Open Slots</Text>
                  {experiences.map((exp) => (
                    <Text key={exp.id} style={styles.listItem}>
                      • {pickBilingualText({ en: exp.titleEn, ta: exp.titleTa }, locale)} — ₹
                      {(exp.pricePerPersonPaise / 100).toFixed(2)} ({exp.durationMinutes} min)
                    </Text>
                  ))}
                  {slots
                    .filter((s) => isMobileSlotBookable(s))
                    .slice(0, 5)
                    .map((s) => {
                      const active = selectedSlotId === s.id;
                      return (
                        <Pressable
                          key={s.id}
                          onPress={() => setSelectedSlotId(s.id)}
                          style={[styles.pill, active ? styles.pillActive : undefined]}
                        >
                          <Text style={[styles.pillText, active ? styles.pillTextActive : undefined]}>
                            {s.slotDate.slice(0, 10)} {s.startTime}–{s.endTime} ({s.remainingSeats}{' '}
                            left)
                          </Text>
                        </Pressable>
                      );
                    })}
                  {customerToken && selectedSlotId ? (
                    paymentOptions?.razorpayEnabled || paymentOptions?.sandboxEnabled || paymentOptions?.offlineEnabled ? (
                      <View style={styles.filterRow}>
                        {availablePaymentMethods.map((method) => (
                          <Pressable key={method} onPress={() => setSelectedPaymentMethod(method)} style={[styles.pill, activePaymentMethod === method ? styles.pillActive : undefined]}>
                            <Text style={[styles.pillText, activePaymentMethod === method ? styles.pillTextActive : undefined]}>{method === 'OFFLINE' ? 'Pay on Arrival' : method === 'RAZORPAY' ? 'Razorpay (Web)' : 'Sandbox'}</Text>
                          </Pressable>
                        ))}
                        <TextInput
                          value={guestCount}
                          onChangeText={setGuestCount}
                          keyboardType="numeric"
                          placeholder="Guests"
                          style={styles.input}
                        />
                        <Pressable onPress={handleMobileReserve} style={styles.primaryAction}>
                          <Text style={styles.primaryActionText}>
                            {activePaymentMethod === 'OFFLINE' ? 'Reserve & Pay at Farm' : activePaymentMethod === 'RAZORPAY' ? 'Reserve Hold (Pay via Razorpay Web)' : 'Reserve & Pay (Sandbox)'}
                          </Text>
                        </Pressable>
                      </View>
                    ) : (
                      <Text style={styles.meta}>
                        Online checkout unavailable; contact farm directly.
                      </Text>
                    )
                  ) : (
                    <Pressable onPress={() => setTab('bookings')} style={styles.secondaryAction}>
                      <Text style={styles.secondaryActionText}>Sign in under My Bookings to book</Text>
                    </Pressable>
                  )}
                </View>
              )}

              {reviewsData.total > 0 && (
                <View style={styles.listBlock}>
                  <Text style={styles.sectionHeading}>
                    Verified Reviews ({reviewsData.total} · ★ {reviewsData.averageRating ?? '-'})
                  </Text>
                  {reviewsData.reviews.slice(0, 5).map((r) => (
                    <Text key={r.id} style={styles.listItem}>
                      ★ {r.rating}/5 · {r.reviewerName}: {r.comment || 'Verified visit'}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          )}
        </View>
      )}

      {tab === 'discover' && !selectedSlug && (
        <View style={styles.catalogContainer}>
          <Text style={styles.subtitle}>{t.mobile.subtitle}</Text>

          <View style={styles.searchCard}>
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={t.web.searchPlaceholder}
              style={styles.input}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pillStrip}>
              <Pressable
                onPress={() => setSelectedDistrictId('')}
                style={[styles.pill, !selectedDistrictId ? styles.pillActive : undefined]}
              >
                <Text style={[styles.pillText, !selectedDistrictId ? styles.pillTextActive : undefined]}>
                  {t.web.allDistricts}
                </Text>
              </Pressable>
              {districts.map((dist) => {
                const active = selectedDistrictId === dist.id;
                return (
                  <Pressable
                    key={dist.id}
                    onPress={() => setSelectedDistrictId(dist.id)}
                    style={[styles.pill, active ? styles.pillActive : undefined]}
                  >
                    <Text style={[styles.pillText, active ? styles.pillTextActive : undefined]}>
                      {pickBilingualText({ en: dist.nameEn, ta: dist.nameTa }, locale)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.filterRow}>
              <Pressable
                onPress={() => setHasDining((v) => !v)}
                style={[styles.pill, hasDining ? styles.pillActive : undefined]}
              >
                <Text style={[styles.pillText, hasDining ? styles.pillTextActive : undefined]}>
                  {t.web.diningBadge}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setHasFarmStay((v) => !v)}
                style={[styles.pill, hasFarmStay ? styles.pillActive : undefined]}
              >
                <Text style={[styles.pillText, hasFarmStay ? styles.pillTextActive : undefined]}>
                  {t.web.farmStayBadge}
                </Text>
              </Pressable>
              <Pressable onPress={() => loadCatalog(true)} style={styles.primaryAction}>
                <Text style={styles.primaryActionText}>{t.web.searchButton}</Text>
              </Pressable>
            </View>
          </View>

          {loading && <ActivityIndicator color="#244B35" />}

          {!loading && farms.length === 0 && !errorMsg && (
            <Text style={styles.emptyText}>{t.web.noFarmsFound}</Text>
          )}

          {farms.map((farm) => (
            <Pressable
              key={farm.id}
              onPress={() => openFarm(farm.slug)}
              style={styles.card}
            >
              {farm.media[0] && (
                <Image
                  source={{ uri: resolveMobileMediaUrl(farm.media[0].url) }}
                  style={styles.cardImage}
                />
              )}
              <Text style={styles.farmName}>
                {pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale)}
              </Text>
              <Text style={styles.farmMeta}>
                {farm.city ? `${farm.city}, ` : ''}
                {pickBilingualText(
                  { en: farm.district.nameEn, ta: farm.district.nameTa },
                  locale
                )}
              </Text>
              {farm.partnerType === 'INDEPENDENT' && farm.partnerBrandName ? (
                <Text style={styles.partnerBadge}>{farm.partnerBrandName}</Text>
              ) : farm.partnerType === 'FRANCHISE' ? (
                <Text style={styles.partnerBadge}>{farm.partnerBrandName || 'TTPS Franchise'}</Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      )}

      <Text style={styles.meta}>
        {t.common.languageLabel}: {t.common.languages[locale]} ({info.name})
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F5F1E7' },
  content: { padding: 20, gap: 16 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
  },
  tabRow: { flexDirection: 'row', gap: 8 },
  badge: { fontSize: 11, fontWeight: '600', color: '#244B35', textTransform: 'uppercase' },
  title: { fontSize: 20, fontWeight: '700', color: '#25342B' },
  subtitle: { fontSize: 13, color: '#79543B' },
  switcherRow: { flexDirection: 'row', gap: 6 },
  langButton: {
    borderWidth: 1,
    borderColor: '#D6D0C2',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: '#ffffff',
  },
  langButtonActive: { borderColor: '#244B35', backgroundColor: '#244B35' },
  langText: { fontSize: 12, fontWeight: '600', color: '#25342B' },
  langTextActive: { color: '#ffffff' },
  catalogContainer: { gap: 12 },
  detailContainer: { gap: 12 },
  searchCard: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5DEC9',
    padding: 12,
    gap: 10,
  },
  input: {
    borderWidth: 1,
    borderColor: '#D6D0C2',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    backgroundColor: '#ffffff',
  },
  pillStrip: { flexDirection: 'row' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  pill: {
    borderWidth: 1,
    borderColor: '#D6D0C2',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 6,
    backgroundColor: '#ffffff',
  },
  pillActive: { borderColor: '#244B35', backgroundColor: '#E6F0EA' },
  pillText: { fontSize: 12, color: '#25342B' },
  pillTextActive: { color: '#244B35', fontWeight: '600' },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5DEC9',
    padding: 14,
    gap: 8,
  },
  cardImage: { width: '100%', height: 150, borderRadius: 8, backgroundColor: '#F5F1E7' },
  heroImage: { width: '100%', height: 200, borderRadius: 8, backgroundColor: '#F5F1E7' },
  farmName: { fontSize: 17, fontWeight: '700', color: '#25342B' },
  farmMeta: { fontSize: 13, color: '#79543B' },
  partnerBadge: { fontSize: 12, fontWeight: '600', color: '#244B35' },
  bodyText: { fontSize: 14, color: '#25342B', lineHeight: 20 },
  infoBox: { backgroundColor: '#F5F1E7', borderRadius: 8, padding: 10, gap: 4 },
  infoTitle: { fontSize: 13, fontWeight: '700', color: '#25342B' },
  infoSub: { fontSize: 11, color: '#79543B' },
  actionsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  primaryAction: {
    backgroundColor: '#244B35',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  primaryActionText: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  secondaryAction: {
    borderWidth: 1,
    borderColor: '#244B35',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  secondaryActionText: { color: '#244B35', fontSize: 13, fontWeight: '600' },
  listBlock: { marginTop: 6, gap: 4 },
  sectionHeading: { fontSize: 14, fontWeight: '700', color: '#25342B' },
  listItem: { fontSize: 13, color: '#25342B' },
  backButton: { paddingVertical: 4 },
  backText: { fontSize: 13, fontWeight: '600', color: '#244B35' },
  errorText: { fontSize: 13, color: '#b91c1c' },
  successText: { fontSize: 13, color: '#244B35', fontWeight: '600' },
  emptyText: { fontSize: 13, color: '#79543B' },
  meta: { marginTop: 8, fontSize: 12, color: '#79543B', textAlign: 'center' },
});
