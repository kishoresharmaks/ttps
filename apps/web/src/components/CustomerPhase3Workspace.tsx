'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useParams } from 'next/navigation';
import { CUSTOMER_AUTH_EVENT, type PublicFarmCardItem, fetchPublicFarms, customerApiRequest, readWebCustomerTokens } from '../lib/public-api';

type TripStop = { id: string; farmId: string; plannedDate: string | null; farm: { name: string; slug: string }; experience: { titleEn: string } | null };
type Trip = { id: string; title: string; startDate: string | null; endDate: string | null; stops: TripStop[] };
type GroupRequestSlot = {
  id: string;
  slotDate: string;
  slot?: {
    startTime: string;
    endTime: string;
    experience?: { titleEn: string; titleTa: string | null };
  };
};
type GroupRequest = {
  id: string;
  farmId: string;
  farm?: { id: string; name: string; nameTa: string | null; city: string | null };
  programType: string;
  preferredStartDate: string;
  preferredEndDate: string;
  estimatedGuests: number;
  requirements: string | null;
  status: string;
  quotedTotalPaise: number | null;
  quoteExpiresAt?: string | null;
  hostNotes: string | null;
  slots?: GroupRequestSlot[];
  convertedBooking?: { id: string; bookingCode: string; status: string } | null;
  checkoutBookings?: Array<{ id: string; bookingCode: string; status: string; expiresAt: string | null }>;
};
type Loyalty = { pointsBalance: number; lifetimePoints: number; tier: string; entries?: Array<{ id: string; pointsDelta: number; description: string; createdAt: string }> };

const fieldClass = 'min-h-11 w-full rounded-xl border border-[#dcd4c3] bg-white px-3 text-sm';
const primaryClass = 'min-h-11 rounded-full bg-[#244B35] px-5 text-sm font-semibold text-white disabled:opacity-50';

export function CustomerPhase3Workspace() {
  const params = useParams<{ locale: string }>();
  const [token, setToken] = useState<string | null>(null);
  const [farms, setFarms] = useState<PublicFarmCardItem[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [groups, setGroups] = useState<GroupRequest[]>([]);
  const [loyalty, setLoyalty] = useState<Loyalty | null>(null);
  const [tripTitle, setTripTitle] = useState('');
  const [selectedTrip, setSelectedTrip] = useState('');
  const [selectedFarm, setSelectedFarm] = useState('');
  const [groupFarm, setGroupFarm] = useState('');
  const [groupType, setGroupType] = useState<'SCHOOL' | 'CORPORATE' | 'COMMUNITY'>('SCHOOL');
  const [groupStart, setGroupStart] = useState('');
  const [groupEnd, setGroupEnd] = useState('');
  const [guestCount, setGuestCount] = useState('');
  const [requirements, setRequirements] = useState('');
  const [checkoutKeys, setCheckoutKeys] = useState<Record<string, string>>({});
  const [loadedAtMs, setLoadedAtMs] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const groupFarms = useMemo(() => farms.filter((farm) => farm.groupVisitSuitable), [farms]);

  async function loadWorkspace(accessToken: string) {
    const [tripRows, groupRows, points, farmRows] = await Promise.all([
      customerApiRequest<Trip[]>('/customer/trips', { accessToken }),
      customerApiRequest<GroupRequest[]>('/customer/group-program-requests', { accessToken }),
      customerApiRequest<Loyalty>('/customer/loyalty', { accessToken }),
      fetchPublicFarms({}),
    ]);
    setTrips(tripRows);
    setGroups(groupRows);
    setLoyalty(points);
    setFarms(farmRows.items);
    setLoadedAtMs(Date.now());
    setSelectedTrip((current) => current || tripRows[0]?.id || '');
    setSelectedFarm((current) => current || farmRows.items[0]?.id || '');
    setGroupFarm((current) => current || farmRows.items.find((farm) => farm.groupVisitSuitable)?.id || '');
  }

  useEffect(() => {
    const syncToken = () => setToken(readWebCustomerTokens()?.accessToken ?? null);
    syncToken();
    window.addEventListener(CUSTOMER_AUTH_EVENT, syncToken);
    window.addEventListener('storage', syncToken);
    return () => {
      window.removeEventListener(CUSTOMER_AUTH_EVENT, syncToken);
      window.removeEventListener('storage', syncToken);
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    Promise.resolve().then(() => loadWorkspace(token)).catch((err: unknown) => {
      if (active) setError(err instanceof Error ? err.message : 'Unable to load your experience planner.');
    });
    return () => { active = false; };
  }, [token]);

  async function mutate(action: () => Promise<unknown>, success: string) {
    if (!token) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await action();
      await loadWorkspace(token);
      setNotice(success);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The request could not be completed.');
    } finally { setBusy(false); }
  }

  async function createTrip(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await mutate(async () => {
      const created = await customerApiRequest<Trip>('/customer/trips', { method: 'POST', accessToken: token, body: { title: tripTitle.trim() } });
      setSelectedTrip(created.id); setTripTitle('');
    }, 'Trip created.');
  }

  async function addStop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTrip || !selectedFarm) return;
    await mutate(() => customerApiRequest(`/customer/trips/${selectedTrip}/stops`, { method: 'POST', accessToken: token, body: { farmId: selectedFarm } }), 'Farm added to your trip.');
  }

  async function createGroupRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await mutate(() => customerApiRequest('/customer/group-program-requests', { method: 'POST', accessToken: token, body: {
      farmId: groupFarm, programType: groupType, preferredStartDate: groupStart,
      preferredEndDate: groupEnd, estimatedGuests: Number(guestCount), requirements: requirements.trim() || undefined,
    } }), 'Your group visit request was sent to the farm.');
  }

  async function reorderTrip(trip: Trip, index: number, direction: -1 | 1) {
    const next = [...trip.stops];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    await mutate(() => customerApiRequest(`/customer/trips/${trip.id}/reorder`, { method: 'POST', accessToken: token, body: { stopIds: next.map((stop) => stop.id) } }), 'Trip order updated.');
  }

  async function startGroupCheckout(groupId: string) {
    if (!token) return;
    const idemKey = checkoutKeys[groupId] ?? `web-grp-${groupId.slice(0, 8)}-${Date.now()}`;
    setCheckoutKeys((prev) => ({ ...prev, [groupId]: idemKey }));
    await mutate(async () => {
      const res = await customerApiRequest<{ booking: { bookingCode: string; status: string } }>(
        `/customer/group-program-requests/${groupId}/checkout`,
        {
          method: 'POST',
          accessToken: token,
          body: { idempotencyKey: idemKey, provider: 'SANDBOX' },
        },
      );
      return res;
    }, 'Group checkout initiated. Complete payment in My Bookings.');
  }

  if (!token) return <section className="rounded-2xl border border-[#e9dfcc] bg-white p-6"><h2 className="text-lg font-bold">Sign in to plan your experience</h2><p className="mt-2 text-sm text-[#68675f]">Trips, group requests and loyalty points are saved to your customer account.</p><a className="mt-4 inline-flex min-h-11 items-center rounded-full bg-[#244B35] px-5 text-sm font-semibold text-white" href={`/${params.locale}/bookings`}>Sign in through My Bookings</a></section>;

  return <div className="space-y-6">
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}

    <section aria-labelledby="trip-planner-title" className="rounded-2xl border border-[#e9dfcc] bg-white p-5 sm:p-7">
      <h2 id="trip-planner-title" className="text-xl font-bold">Plan a multi-farm trip</h2>
      <p className="mt-1 text-sm text-[#68675f]">Save farms in visit order. This is a planning list; it does not reserve a slot.</p>
      <form onSubmit={createTrip} className="mt-4 flex flex-wrap gap-2"><input aria-label="Trip name" required minLength={2} maxLength={120} value={tripTitle} onChange={(e) => setTripTitle(e.target.value)} placeholder="Trip name" className={`${fieldClass} max-w-sm`} /><button className={primaryClass} disabled={busy}>Create trip</button></form>
      {trips.length > 0 && <>
        <div className="mt-5 flex flex-wrap gap-2"><label className="sr-only" htmlFor="trip-select">Choose trip</label><select id="trip-select" className={`${fieldClass} max-w-sm`} value={selectedTrip} onChange={(e) => setSelectedTrip(e.target.value)}>{trips.map((trip) => <option key={trip.id} value={trip.id}>{trip.title}</option>)}</select></div>
        <form onSubmit={addStop} className="mt-3 flex flex-wrap gap-2"><label className="sr-only" htmlFor="trip-farm-select">Farm to add</label><select id="trip-farm-select" className={`${fieldClass} max-w-sm`} required value={selectedFarm} onChange={(e) => setSelectedFarm(e.target.value)}>{farms.map((farm) => <option key={farm.id} value={farm.id}>{farm.name}</option>)}</select><button className={primaryClass} disabled={busy}>Add farm</button></form>
        {trips.filter((trip) => trip.id === selectedTrip).map((trip) => <ol key={trip.id} className="mt-4 space-y-2">{trip.stops.map((stop, index) => <li key={stop.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#faf7f0] p-3"><span className="text-sm font-medium">{index + 1}. {stop.farm.name}{stop.experience ? ` · ${stop.experience.titleEn}` : ''}</span><span className="flex gap-2"><button type="button" aria-label={`Move ${stop.farm.name} earlier`} disabled={busy || index === 0} onClick={() => void reorderTrip(trip, index, -1)} className="rounded-lg border px-3 py-1 text-sm disabled:opacity-40">↑</button><button type="button" aria-label={`Move ${stop.farm.name} later`} disabled={busy || index === trip.stops.length - 1} onClick={() => void reorderTrip(trip, index, 1)} className="rounded-lg border px-3 py-1 text-sm disabled:opacity-40">↓</button></span></li>)}</ol>)}
      </>}
      {trips.length === 0 && <p className="mt-4 text-sm text-[#68675f]">Create a trip to start adding farms.</p>}
    </section>

    <section aria-labelledby="group-visit-title" className="rounded-2xl border border-[#e9dfcc] bg-white p-5 sm:p-7">
      <h2 id="group-visit-title" className="text-xl font-bold">Request a school, corporate or community visit</h2>
      <p className="mt-1 text-sm text-[#68675f]">The farm will review your dates and send a quote. The request does not confirm a booking.</p>
      <form onSubmit={createGroupRequest} className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold">Farm<select className={`${fieldClass} mt-1`} required value={groupFarm} onChange={(e) => setGroupFarm(e.target.value)}>{groupFarms.map((farm) => <option key={farm.id} value={farm.id}>{farm.name}</option>)}</select></label>
        <label className="text-xs font-semibold">Program type<select className={`${fieldClass} mt-1`} value={groupType} onChange={(e) => setGroupType(e.target.value as typeof groupType)}><option value="SCHOOL">School</option><option value="CORPORATE">Corporate</option><option value="COMMUNITY">Community</option></select></label>
        <label className="text-xs font-semibold">Preferred from<input className={`${fieldClass} mt-1`} type="date" required value={groupStart} onChange={(e) => setGroupStart(e.target.value)} /></label>
        <label className="text-xs font-semibold">Preferred through<input className={`${fieldClass} mt-1`} type="date" min={groupStart || undefined} required value={groupEnd} onChange={(e) => setGroupEnd(e.target.value)} /></label>
        <label className="text-xs font-semibold">Estimated guests<input className={`${fieldClass} mt-1`} type="number" min={1} max={5000} required value={guestCount} onChange={(e) => setGuestCount(e.target.value)} /></label>
        <label className="text-xs font-semibold">Requirements<textarea className={`${fieldClass} mt-1 py-2`} maxLength={2000} value={requirements} onChange={(e) => setRequirements(e.target.value)} placeholder="Meals, learning activities, accessibility needs..." /></label>
        <div><button className={primaryClass} disabled={busy || groupFarms.length === 0}>Send group request</button>{groupFarms.length === 0 && <p className="mt-2 text-xs text-[#68675f]">No live farm currently accepts group requests.</p>}</div>
      </form>
      <div className="mt-5 space-y-3">{groups.map((group) => {
        const isExpired =
          group.status === 'QUOTED' &&
          Boolean(group.quoteExpiresAt) &&
          loadedAtMs > 0 &&
          new Date(group.quoteExpiresAt!).getTime() <= loadedAtMs;
        const activeCheckout = group.checkoutBookings?.[0] ?? null;
        const farmLabel = group.farm?.name ?? farms.find((farm) => farm.id === group.farmId)?.name ?? 'Farm';

        return (
          <article key={group.id} className="rounded-xl border border-[#e5dccb] bg-[#FAF9F6] p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <strong className="text-sm text-[#133822]">{farmLabel} · {group.programType}</strong>
              <span className="rounded-full bg-[#F2ECE1] px-3 py-1 text-xs font-semibold text-[#133822]">
                {isExpired ? 'QUOTE EXPIRED' : group.status.replaceAll('_', ' ')}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#68675f]">
              {group.preferredStartDate.slice(0, 10)} – {group.preferredEndDate.slice(0, 10)} · {group.estimatedGuests} guests
              {group.requirements ? ` · ${group.requirements}` : ''}
            </p>
            {group.quotedTotalPaise !== null && (
              <p className="mt-2 text-sm font-semibold text-[#133822]">
                All-inclusive quote: ₹{(group.quotedTotalPaise / 100).toFixed(2)} (no extra platform fee)
                {group.quoteExpiresAt ? ` · Valid until ${new Date(group.quoteExpiresAt).toLocaleString()}` : ''}
              </p>
            )}
            {group.hostNotes && (
              <p className="mt-1 text-xs text-[#5d5a52]">Host note: {group.hostNotes}</p>
            )}
            {(group.slots?.length ?? 0) > 0 && (
              <p className="mt-1 text-xs text-[#5d5a52]">
                Reserved schedule: {group.slots?.map((gs) => `${gs.slotDate.slice(0, 10)}${gs.slot ? ` (${gs.slot.startTime}–${gs.slot.endTime})` : ''}`).join(', ')}
              </p>
            )}
            {group.status === 'QUOTED' && !isExpired && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={primaryClass}
                  disabled={busy}
                  onClick={() =>
                    void mutate(
                      () => customerApiRequest(`/customer/group-program-requests/${group.id}/accept`, { method: 'POST', accessToken: token }),
                      'Quote accepted. Proceed to checkout to reserve and pay.',
                    )
                  }
                >
                  Accept quote
                </button>
                <button
                  type="button"
                  className="min-h-11 rounded-full border border-[#d6ccb9] bg-white px-5 text-sm font-semibold text-[#133822] disabled:opacity-50"
                  disabled={busy}
                  onClick={() =>
                    void mutate(
                      () => customerApiRequest(`/customer/group-program-requests/${group.id}/decline`, { method: 'POST', accessToken: token, body: {} }),
                      'Quotation declined.',
                    )
                  }
                >
                  Decline quote
                </button>
              </div>
            )}
            {isExpired && (
              <p className="mt-2 text-xs font-medium text-[#D4652F]">
                This 72-hour quotation has expired and can no longer be accepted.
              </p>
            )}
            {group.status === 'ACCEPTED' && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className={primaryClass}
                  disabled={busy}
                  onClick={() => void startGroupCheckout(group.id)}
                >
                  {activeCheckout?.status === 'PENDING_PAYMENT' ? 'Resume Group Checkout' : 'Proceed to Group Checkout'}
                </button>
                {activeCheckout && (
                  <a
                    href={`/${params.locale}/bookings`}
                    className="text-xs font-semibold text-[#D4652F] underline"
                  >
                    Open {activeCheckout.bookingCode} in My Bookings ({activeCheckout.status})
                  </a>
                )}
              </div>
            )}
            {group.convertedBooking && (
              <p className="mt-2 text-xs font-semibold text-emerald-800">
                Confirmed Booking: {group.convertedBooking.bookingCode} ({group.convertedBooking.status})
              </p>
            )}
          </article>
        );
      })}</div>
    </section>

    <section aria-labelledby="loyalty-title" className="rounded-2xl border border-[#e9dfcc] bg-white p-5 sm:p-7">
      <h2 id="loyalty-title" className="text-xl font-bold">Visit points</h2><div className="mt-3 grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-[#faf7f0] p-4"><p className="text-xs text-[#68675f]">Available points</p><strong className="text-2xl">{loyalty?.pointsBalance ?? 0}</strong></div><div className="rounded-xl bg-[#faf7f0] p-4"><p className="text-xs text-[#68675f]">Lifetime points</p><strong className="text-2xl">{loyalty?.lifetimePoints ?? 0}</strong></div><div className="rounded-xl bg-[#faf7f0] p-4"><p className="text-xs text-[#68675f]">Tier</p><strong className="text-2xl">{loyalty?.tier ?? 'EXPLORER'}</strong></div></div><p className="mt-3 text-xs text-[#68675f]">Points, if configured, are added after a completed verified visit. Current default rate is 0 points per ₹100.</p>
      {(loyalty?.entries?.length ?? 0) > 0 && <ul className="mt-4 divide-y">{loyalty?.entries?.map((entry) => <li key={entry.id} className="flex justify-between gap-3 py-2 text-sm"><span>{entry.description}<small className="block text-xs text-[#68675f]">{new Date(entry.createdAt).toLocaleDateString()}</small></span><strong>{entry.pointsDelta > 0 ? '+' : ''}{entry.pointsDelta}</strong></li>)}</ul>}
    </section>
  </div>;
}
