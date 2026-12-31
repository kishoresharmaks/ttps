'use client';

import { Badge, Button, Input, LayerCard } from '@cloudflare/kumo';
import {
  CalendarPlusIcon,
  TrashIcon,
  UploadSimpleIcon,
} from '@phosphor-icons/react';
import {
  FARM_EVENT_CATEGORIES,
  FARM_EVENT_CATEGORY_LABELS,
  FarmEventCategory,
  FarmEventDto,
  FarmEventStatus,
} from '@ttps/shared';
import type { ChangeEvent, FormEvent } from 'react';
import { useCallback, useEffect, useState } from 'react';
import { FarmerShell } from '../../../components/FarmerShell';
import {
  ConsoleAlert,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { ApiErrorPayload, getApiBaseUrl, portalApiRequest } from '../../../lib/portal-api';

interface FarmerFarmItem {
  id: string;
  name: string;
  nameTa: string | null;
  status: string;
}

interface EventFormState {
  farmId: string;
  titleEn: string;
  titleTa: string;
  descriptionEn: string;
  descriptionTa: string;
  category: FarmEventCategory;
  eventDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  entryFeeInr: string;
  maxCapacity: string;
  highlights: string;
  imageUrl: string;
  showContact: boolean;
  status: 'DRAFT' | 'PUBLISHED';
}

const EMPTY_FORM: EventFormState = {
  farmId: '',
  titleEn: '',
  titleTa: '',
  descriptionEn: '',
  descriptionTa: '',
  category: 'FESTIVAL',
  eventDate: '',
  endDate: '',
  startTime: '09:00',
  endTime: '17:00',
  entryFeeInr: '',
  maxCapacity: '',
  highlights: '',
  imageUrl: '',
  showContact: true,
  status: 'PUBLISHED',
};

function resolveAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  return `${getApiBaseUrl().replace(/\/+$/, '')}${url.startsWith('/') ? '' : '/'}${url}`;
}

function statusBadgeVariant(status: FarmEventStatus): 'green' | 'orange' | 'secondary' {
  if (status === 'PUBLISHED') return 'green';
  if (status === 'CANCELLED') return 'orange';
  return 'secondary';
}

function FarmerEventsInner({ accessToken }: { accessToken: string | null }) {
  const [farms, setFarms] = useState<FarmerFarmItem[]>([]);
  const [events, setEvents] = useState<FarmEventDto[]>([]);
  const [filterFarmId, setFilterFarmId] = useState<string>('');
  const [form, setForm] = useState<EventFormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const [farmList, eventList] = await Promise.all([
        portalApiRequest<FarmerFarmItem[]>('/farmer/farms', { accessToken }),
        portalApiRequest<FarmEventDto[]>(
          `/farmer/events${filterFarmId ? `?farmId=${encodeURIComponent(filterFarmId)}` : ''}`,
          { accessToken },
        ),
      ]);
      setFarms(farmList);
      setEvents(eventList);
      setForm((prev) => ({
        ...prev,
        farmId: prev.farmId || farmList.find((f) => f.status === 'PUBLISHED')?.id || farmList[0]?.id || '',
      }));
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: (err as ApiErrorPayload).message || 'Unable to load farms or events.',
      });
    } finally {
      setLoading(false);
    }
  }, [accessToken, filterFarmId]);

  useEffect(() => {
    queueMicrotask(() => { void loadData(); });
  }, [loadData]);

  if (!accessToken) {
    return <ConsoleLoading label="Verifying farmer session…" />;
  }

  const handlePhotoUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${getApiBaseUrl().replace(/\/+$/, '')}/farmer/events/upload-photo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: fd,
      });
      const json = (await res.json().catch(() => ({}))) as { url?: string; message?: string };
      if (!res.ok || !json.url) {
        throw new Error(json.message || 'Image upload failed.');
      }
      setForm((p) => ({ ...p, imageUrl: json.url ?? '' }));
      setFeedback({ kind: 'success', text: 'Event photo uploaded.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to upload photo.',
      });
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      farmId: farms.find((f) => f.status === 'PUBLISHED')?.id || farms[0]?.id || '',
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.farmId) {
      setFeedback({ kind: 'error', text: 'Select a farm first.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const payload = {
        farmId: form.farmId,
        titleEn: form.titleEn,
        titleTa: form.titleTa || null,
        descriptionEn: form.descriptionEn,
        descriptionTa: form.descriptionTa || null,
        category: form.category,
        eventDate: form.eventDate,
        endDate: form.endDate || null,
        startTime: form.startTime || null,
        endTime: form.endTime || null,
        entryFeeInr: form.entryFeeInr !== '' ? Number(form.entryFeeInr) : null,
        maxCapacity: form.maxCapacity !== '' ? Number(form.maxCapacity) : null,
        highlights: form.highlights || null,
        imageUrl: form.imageUrl || null,
        showContact: form.showContact,
        status: form.status,
      };

      if (editingId) {
        const { farmId: _omit, ...updatePayload } = payload;
        void _omit;
        await portalApiRequest(`/farmer/events/${editingId}`, {
          method: 'PATCH',
          accessToken,
          body: updatePayload,
        });
        setFeedback({ kind: 'success', text: 'Event updated successfully.' });
      } else {
        await portalApiRequest('/farmer/events', {
          method: 'POST',
          accessToken,
          body: payload,
        });
        setFeedback({ kind: 'success', text: 'Event created successfully.' });
      }
      resetForm();
      await loadData();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: (err as ApiErrorPayload).message || 'Could not save event.',
      });
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (ev: FarmEventDto) => {
    setEditingId(ev.id);
    setForm({
      farmId: ev.farmId,
      titleEn: ev.titleEn,
      titleTa: ev.titleTa ?? '',
      descriptionEn: ev.descriptionEn,
      descriptionTa: ev.descriptionTa ?? '',
      category: ev.category,
      eventDate: ev.eventDate,
      endDate: ev.endDate ?? '',
      startTime: ev.startTime ?? '',
      endTime: ev.endTime ?? '',
      entryFeeInr: ev.entryFeePaise !== null ? String(Math.round(ev.entryFeePaise / 100)) : '',
      maxCapacity: ev.maxCapacity !== null ? String(ev.maxCapacity) : '',
      highlights: ev.highlights ?? '',
      imageUrl: ev.imageUrl ?? '',
      showContact: ev.showContact,
      status: ev.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
    });
  };

  const handleStatusChange = async (eventId: string, status: FarmEventStatus) => {
    try {
      await portalApiRequest(`/farmer/events/${eventId}`, {
        method: 'PATCH',
        accessToken,
        body: { status },
      });
      await loadData();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: (err as ApiErrorPayload).message || 'Unable to update event status.',
      });
    }
  };

  const handleDelete = async (eventId: string) => {
    try {
      await portalApiRequest(`/farmer/events/${eventId}`, {
        method: 'DELETE',
        accessToken,
      });
      setFeedback({ kind: 'success', text: 'Event deleted.' });
      await loadData();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: (err as ApiErrorPayload).message || 'Unable to delete event.',
      });
    }
  };

  const photoPreview = resolveAssetUrl(form.imageUrl);

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Farm Events"
        subtitle="Create and manage festivals, workshops, 90's games, food feasts, and seasonal events showcased directly in the TTPS mobile app."
      />

      {feedback ? (
        <ConsoleAlert
          variant={feedback.kind === 'success' ? 'success' : 'error'}
          title={feedback.kind === 'success' ? 'Updated' : 'Error'}
          description={feedback.text}
        />
      ) : null}

      <ConsoleSection
        title={editingId ? 'Edit Event' : 'Add New Farm Event'}
        description="Published events on live farms immediately appear under Farm Events on the mobile Home screen."
      >
        {farms.length === 0 && !loading ? (
          <ConsoleAlert
            variant="info"
            title="No farms yet"
            description="Create a farm first under My Farms before adding events."
          />
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-default" htmlFor="ev-farm">
                  Select Farm
                </label>
                <select
                  id="ev-farm"
                  required
                  disabled={Boolean(editingId)}
                  value={form.farmId}
                  onChange={(e) => setForm((p) => ({ ...p, farmId: e.target.value }))}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
                >
                  <option value="">Choose a farm…</option>
                  {farms.map((farm) => (
                    <option key={farm.id} value={farm.id}>
                      {farm.name} ({farm.status})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-default" htmlFor="ev-category">
                  Event Category
                </label>
                <select
                  id="ev-category"
                  value={form.category}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, category: e.target.value as FarmEventCategory }))
                  }
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
                >
                  {FARM_EVENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {FARM_EVENT_CATEGORY_LABELS[cat].en}
                    </option>
                  ))}
                </select>
              </div>

              <Input
                label="Event Title (English)"
                required
                value={form.titleEn}
                onChange={(e) => setForm((p) => ({ ...p, titleEn: e.target.value }))}
                placeholder="e.g. Pongal Village Festival & Bullock Ride"
              />
              <Input
                label="Event Title (Tamil, optional)"
                value={form.titleTa}
                onChange={(e) => setForm((p) => ({ ...p, titleTa: e.target.value }))}
                placeholder="எ.கா. பொங்கல் கிராமிய திருவிழா"
              />

              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-medium text-kumo-default" htmlFor="ev-desc-en">
                  Description (English)
                </label>
                <textarea
                  id="ev-desc-en"
                  required
                  rows={3}
                  value={form.descriptionEn}
                  onChange={(e) => setForm((p) => ({ ...p, descriptionEn: e.target.value }))}
                  placeholder="Describe activities, food, what visitors should bring, and what makes it special…"
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
                />
              </div>

              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-medium text-kumo-default" htmlFor="ev-desc-ta">
                  Description (Tamil, optional)
                </label>
                <textarea
                  id="ev-desc-ta"
                  rows={2}
                  value={form.descriptionTa}
                  onChange={(e) => setForm((p) => ({ ...p, descriptionTa: e.target.value }))}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
                />
              </div>

              <Input
                label="Start Date"
                type="date"
                required
                value={form.eventDate}
                onChange={(e) => setForm((p) => ({ ...p, eventDate: e.target.value }))}
              />
              <Input
                label="End Date (optional)"
                type="date"
                value={form.endDate}
                onChange={(e) => setForm((p) => ({ ...p, endDate: e.target.value }))}
              />
              <Input
                label="Start Time (HH:MM)"
                type="time"
                value={form.startTime}
                onChange={(e) => setForm((p) => ({ ...p, startTime: e.target.value }))}
              />
              <Input
                label="End Time (HH:MM)"
                type="time"
                value={form.endTime}
                onChange={(e) => setForm((p) => ({ ...p, endTime: e.target.value }))}
              />
              <Input
                label="Entry Fee (INR, 0 for Free)"
                type="number"
                min="0"
                value={form.entryFeeInr}
                onChange={(e) => setForm((p) => ({ ...p, entryFeeInr: e.target.value }))}
                placeholder="e.g. 250"
              />
              <Input
                label="Max Capacity (guests, optional)"
                type="number"
                min="1"
                value={form.maxCapacity}
                onChange={(e) => setForm((p) => ({ ...p, maxCapacity: e.target.value }))}
                placeholder="e.g. 50"
              />
              <div className="md:col-span-2">
                <Input
                  label="Highlights / Extras (optional)"
                  value={form.highlights}
                  onChange={(e) => setForm((p) => ({ ...p, highlights: e.target.value }))}
                  placeholder="e.g. Unlimited banana-leaf lunch, kids games, parking available"
                />
              </div>

              {/* Photo Upload + URL */}
              <div className="md:col-span-2 rounded-xl border border-kumo-fill bg-kumo-tint/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-kumo-default">Event Cover Photo</p>
                    <p className="text-xs text-kumo-subtle">Upload PNG/JPEG/WebP (max 5 MB) or paste an image URL.</p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-kumo-fill bg-kumo-base px-3 py-1.5 text-xs font-medium text-kumo-default hover:bg-kumo-tint">
                    <UploadSimpleIcon size={14} />
                    <span>{uploading ? 'Uploading…' : 'Upload Photo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      disabled={uploading}
                      onChange={(e) => void handlePhotoUpload(e)}
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {photoPreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photoPreview}
                      alt="Event cover preview"
                      className="h-20 w-28 rounded-lg border border-kumo-fill object-cover"
                    />
                  ) : null}
                  <div className="min-w-60 flex-1">
                    <Input
                      label="Image URL"
                      value={form.imageUrl}
                      onChange={(e) => setForm((p) => ({ ...p, imageUrl: e.target.value }))}
                      placeholder="/media/files/events/... or https://..."
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-default" htmlFor="ev-status">
                  Publish Status
                </label>
                <select
                  id="ev-status"
                  value={form.status}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, status: e.target.value as 'DRAFT' | 'PUBLISHED' }))
                  }
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
                >
                  <option value="PUBLISHED">Published (visible on mobile app)</option>
                  <option value="DRAFT">Draft (hidden until ready)</option>
                </select>
              </div>

              <label className="flex items-center gap-2 pt-5 text-sm text-kumo-default">
                <input
                  type="checkbox"
                  checked={form.showContact}
                  onChange={(e) => setForm((p) => ({ ...p, showContact: e.target.checked }))}
                />
                <span>Show farm call &amp; WhatsApp button on this event</span>
              </label>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <Button type="submit" variant="primary" loading={saving} disabled={saving}>
                <CalendarPlusIcon size={15} /> {editingId ? 'Save Changes' : 'Create Event'}
              </Button>
              {editingId ? (
                <Button type="button" variant="secondary" onClick={resetForm}>
                  Cancel Edit
                </Button>
              ) : null}
            </div>
          </form>
        )}
      </ConsoleSection>

      <ConsoleSection
        title="Your Events"
        description="Filter by farm, publish drafts, cancel, edit, or delete events."
      >
        <div className="mb-4 max-w-xs">
          <select
            value={filterFarmId}
            onChange={(e) => setFilterFarmId(e.target.value)}
            className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
          >
            <option value="">All Farms</option>
            {farms.map((farm) => (
              <option key={farm.id} value={farm.id}>
                {farm.name}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <ConsoleLoading label="Loading events…" />
        ) : events.length === 0 ? (
          <p className="text-sm text-kumo-subtle">No events created yet. Add your first event above!</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {events.map((ev) => {
              const img = resolveAssetUrl(ev.imageUrl);
              return (
                <LayerCard key={ev.id} className="overflow-hidden p-0">
                  <div className="flex gap-3 p-4">
                    {img ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={img}
                        alt={ev.titleEn}
                        className="h-24 w-24 shrink-0 rounded-xl border border-kumo-fill object-cover"
                      />
                    ) : null}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={statusBadgeVariant(ev.status)}>{ev.status}</Badge>
                        <Badge variant="secondary">{FARM_EVENT_CATEGORY_LABELS[ev.category].en}</Badge>
                      </div>
                      <h3 className="truncate text-sm font-semibold text-kumo-default">{ev.titleEn}</h3>
                      <p className="text-xs text-kumo-subtle">
                        {ev.farmName} · {ev.eventDate}
                        {ev.startTime ? ` · ${ev.startTime}` : ''}
                      </p>
                      <p className="line-clamp-2 text-xs text-kumo-subtle">{ev.descriptionEn}</p>
                      <div className="flex flex-wrap gap-1.5 pt-2">
                        <Button size="xs" variant="secondary" onClick={() => startEdit(ev)}>
                          Edit
                        </Button>
                        {ev.status !== 'PUBLISHED' ? (
                          <Button
                            size="xs"
                            variant="primary"
                            onClick={() => void handleStatusChange(ev.id, 'PUBLISHED')}
                          >
                            Publish
                          </Button>
                        ) : (
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() => void handleStatusChange(ev.id, 'CANCELLED')}
                          >
                            Cancel Event
                          </Button>
                        )}
                        <Button
                          size="xs"
                          variant="outline"
                          icon={<TrashIcon size={12} />}
                          onClick={() => void handleDelete(ev.id)}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  </div>
                </LayerCard>
              );
            })}
          </div>
        )}
      </ConsoleSection>
    </div>
  );
}

export default function FarmerEventsPage() {
  return (
    <FarmerShell>
      {({ accessToken }) => <FarmerEventsInner accessToken={accessToken} />}
    </FarmerShell>
  );
}
