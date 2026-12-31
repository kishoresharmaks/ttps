'use client';

import { Badge, Button, Input, LayerCard, Table } from '@cloudflare/kumo';
import {
  ClipboardTextIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react';
import {
  CATALOGUE_CATEGORIES,
  CatalogueCategoryCode,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
  updateCatalogueItemSchema,
} from '@ttps/shared';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import { ActivityImageUploader } from '../../../components/ActivityImageUploader';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface CatalogueItemRow {
  id: string;
  category: CatalogueCategoryCode;
  code: string;
  labelEn: string;
  labelTa: string | null;
  imageUrl?: string | null;
  isActive: boolean;
  sortOrder: number;
  usageCount?: number;
}

const CATEGORY_LABELS: Record<CatalogueCategoryCode, string> = {
  FARM_CATEGORY: 'Farm Category',
  ACTIVITY_TAG: 'Activity Tag',
  FACILITY_PRESET: 'Facility Preset',
};

function AdminCataloguesInner({
  locale,
  accessToken,
  actor,
  authLoading,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
  actor: OpsActorProfile | null;
  authLoading: boolean;
}) {
  const t = getTranslations(locale);
  const [items, setItems] = useState<CatalogueItemRow[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [newCategory, setNewCategory] = useState<CatalogueCategoryCode>('FARM_CATEGORY');
  const [newCode, setNewCode] = useState('');
  const [newLabelEn, setNewLabelEn] = useState('');
  const [newLabelTa, setNewLabelTa] = useState('');
  const [newImageUrl, setNewImageUrl] = useState<string | null>(null);
  const [newSortOrder, setNewSortOrder] = useState('10');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [editingItem, setEditingItem] = useState<CatalogueItemRow | null>(null);
  const [editCode, setEditCode] = useState('');
  const [editLabelEn, setEditLabelEn] = useState('');
  const [editLabelTa, setEditLabelTa] = useState('');
  const [editImageUrl, setEditImageUrl] = useState<string | null>(null);
  const [editSortOrder, setEditSortOrder] = useState('0');
  const [editActive, setEditActive] = useState(true);
  const [deletingItem, setDeletingItem] = useState<CatalogueItemRow | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    let active = true;
    const qs = categoryFilter ? `?category=${categoryFilter}` : '';
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return portalApiRequest<CatalogueItemRow[]>(`/admin/catalogues${qs}`, { accessToken });
      })
      .then((rows) => {
        if (active) setItems(rows);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load catalogues');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified, categoryFilter, reloadTick]);

  async function handleCreateItem(event: FormEvent) {
    event.preventDefault();
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest('/admin/catalogues', {
        method: 'POST',
        accessToken,
        body: {
          category: newCategory,
          code: newCode.trim().toLowerCase(),
          labelEn: newLabelEn.trim(),
          labelTa: newLabelTa.trim() || undefined,
          imageUrl: newImageUrl || undefined,
          sortOrder: Number(newSortOrder || 0),
        },
      });
      setNewCode('');
      setNewLabelEn('');
      setNewLabelTa('');
      setNewImageUrl(null);
      setStatusMsg('Reference catalogue item added.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to add catalogue item');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleActive(item: CatalogueItemRow) {
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/catalogues/${item.id}`, {
        method: 'PATCH',
        accessToken,
        body: { isActive: !item.isActive },
      });
      setStatusMsg(
        `${item.labelEn} marked ${!item.isActive ? 'active' : 'inactive'}.`
      );
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update catalogue item');
    } finally {
      setBusy(false);
    }
  }

  function openEditModal(item: CatalogueItemRow) {
    setErrorMsg(null);
    setStatusMsg(null);
    setEditingItem(item);
    setEditCode(item.code);
    setEditLabelEn(item.labelEn);
    setEditLabelTa(item.labelTa ?? '');
    setEditImageUrl(item.imageUrl ?? null);
    setEditSortOrder(String(item.sortOrder));
    setEditActive(item.isActive);
  }

  async function handleSaveEdit(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !editingItem) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const codeLocked = editingItem.category === 'FARM_CATEGORY' && (editingItem.usageCount ?? 0) > 0;
    const payload = {
      ...(codeLocked ? {} : { code: editCode.trim().toLowerCase() }),
      labelEn: editLabelEn.trim(),
      labelTa: editLabelTa.trim() ? editLabelTa.trim() : null,
      imageUrl: editImageUrl ?? null,
      sortOrder: Number(editSortOrder || 0),
      isActive: editActive,
    };

    const parsed = updateCatalogueItemSchema.safeParse(payload);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid catalogue item values');
      return;
    }

    setBusy(true);
    try {
      await portalApiRequest(`/admin/catalogues/${editingItem.id}`, {
        method: 'PATCH',
        accessToken,
        body: parsed.data,
      });
      setEditingItem(null);
      setStatusMsg('Reference catalogue item updated.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update catalogue item');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!accessToken || !deletingItem) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/catalogues/${deletingItem.id}`, {
        method: 'DELETE',
        accessToken,
      });
      const deletedLabel = deletingItem.labelEn;
      setDeletingItem(null);
      setStatusMsg(`Catalogue item '${deletedLabel}' deleted.`);
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to delete catalogue item');
    } finally {
      setBusy(false);
    }
  }

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor || !actor.mfaVerified) {
    return (
      <ConsoleLinkButton href="/admin/login" variant="primary">
        {t.opsPortal.signInCta}
      </ConsoleLinkButton>
    );
  }
  if (!actor.permissions.includes('district.manage')) {
    return (
      <ConsoleAlert
        variant="error"
        title="Permission Required"
        description="Your Admin account does not hold district.manage permission."
      />
    );
  }

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.adminEyebrow}
        title="Reference Data Catalogues"
        subtitle="Manage bilingual farm categories, standard activity tags, and facility presets across the platform."
        icon={<ClipboardTextIcon size={20} weight="duotone" />}
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      <ConsoleSection title="Add Bilingual Catalogue Item">
        <form onSubmit={handleCreateItem} className="space-y-3">
          <div className="grid gap-3 md:grid-cols-5 items-end">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle">Category</label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as CatalogueCategoryCode)}
                className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
              >
                {CATALOGUE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
            <Input
              label="Code slug"
              type="text"
              required
              className="w-full min-w-0"
              placeholder="e.g. pottery-craft"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
            />
            <Input
              label="English label"
              type="text"
              required
              className="w-full min-w-0"
              placeholder="Traditional Pottery"
              value={newLabelEn}
              onChange={(e) => setNewLabelEn(e.target.value)}
            />
            <Input
              label="Tamil label"
              type="text"
              className="w-full min-w-0"
              placeholder="பாரம்பரிய மண்பாண்டம்"
              value={newLabelTa}
              onChange={(e) => setNewLabelTa(e.target.value)}
            />
            <Input
              label="Sort order"
              type="number"
              className="w-full min-w-0"
              value={newSortOrder}
              onChange={(e) => setNewSortOrder(e.target.value)}
            />
          </div>
          <div className="rounded-lg border border-kumo-fill bg-kumo-elevated p-3">
            <label className="mb-1.5 block text-xs font-medium text-kumo-subtle">
              Activity / Catalogue Image (optional — 4:3 Landscape recommended, 1200×900 px)
            </label>
            <ActivityImageUploader
              value={newImageUrl}
              onChange={setNewImageUrl}
              uploadPath="/admin/catalogues/image"
              accessToken={accessToken}
              disabled={busy}
              compact
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            loading={busy}
            disabled={busy}
            icon={<PlusIcon size={15} />}
          >
            Add Catalogue Item
          </Button>
        </form>
      </ConsoleSection>

      <ConsoleSection
        title={`Catalogue Directory (${items.length})`}
        actions={
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-1.5 text-xs text-kumo-default"
          >
            <option value="">All Categories</option>
            {CATALOGUE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        }
      >
        {loading && <ConsoleLoading label={t.common.loading} />}

        <LayerCard className="overflow-hidden p-0">
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.Head>Category</Table.Head>
                <Table.Head>Code</Table.Head>
                <Table.Head>Label (EN / TA)</Table.Head>
                <Table.Head>Order</Table.Head>
                <Table.Head>Status</Table.Head>
                <Table.Head>Action</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {items.map((item) => (
                <Table.Row key={item.id}>
                  <Table.Cell className="text-xs font-medium">
                    {CATEGORY_LABELS[item.category]}
                  </Table.Cell>
                  <Table.Cell className="font-mono text-xs text-kumo-subtle">{item.code}</Table.Cell>
                  <Table.Cell>
                    <div className="font-semibold text-kumo-strong">
                      {pickBilingualText({ en: item.labelEn, ta: item.labelTa }, locale)}
                    </div>
                    {item.labelTa && (
                      <div className="text-xs text-kumo-subtle">
                        EN: {item.labelEn} · TA: {item.labelTa}
                      </div>
                    )}
                  </Table.Cell>
                  <Table.Cell className="tabular-nums text-xs">{item.sortOrder}</Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={item.isActive ? 'green' : 'neutral'}>
                        {item.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </Badge>
                      {(item.usageCount ?? 0) > 0 && (
                        <Badge variant="blue">{item.usageCount} farm(s)</Badge>
                      )}
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={busy}
                        icon={<PencilSimpleIcon size={13} />}
                        onClick={() => openEditModal(item)}
                      >
                        Edit
                      </Button>
                      <Button
                        size="xs"
                        variant={item.isActive ? 'secondary-destructive' : 'secondary'}
                        disabled={busy}
                        onClick={() => handleToggleActive(item)}
                      >
                        {item.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary-destructive"
                        disabled={busy}
                        icon={<TrashIcon size={13} />}
                        onClick={() => {
                          setErrorMsg(null);
                          setDeletingItem(item);
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </LayerCard>
      </ConsoleSection>

      {editingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-catalogue-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setEditingItem(null);
          }}
        >
          <div className="my-auto w-full max-w-md rounded-2xl border border-kumo-fill bg-kumo-base shadow-xl">
            <div className="flex items-center justify-between border-b border-kumo-fill px-5 py-4">
              <div>
                <h2 id="edit-catalogue-title" className="text-base font-semibold text-kumo-strong">
                  Edit Catalogue Item
                </h2>
                <p className="text-xs text-kumo-subtle">{CATEGORY_LABELS[editingItem.category]}</p>
              </div>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                aria-label="Close edit catalogue modal"
                disabled={busy}
                onClick={() => setEditingItem(null)}
              >
                <XIcon size={15} />
              </Button>
            </div>
            <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3 p-5 text-xs">
              {editingItem.category === 'FARM_CATEGORY' && (editingItem.usageCount ?? 0) > 0 && (
                <ConsoleAlert
                  variant="info"
                  description={`Code '${editingItem.code}' is locked because ${editingItem.usageCount} farm(s) already reference it. You can still update the labels, sort order, and active state.`}
                />
              )}
              <Input
                label="Code slug"
                type="text"
                required
                disabled={
                  busy ||
                  (editingItem.category === 'FARM_CATEGORY' && (editingItem.usageCount ?? 0) > 0)
                }
                value={editCode}
                onChange={(e) => setEditCode(e.target.value)}
              />
              <Input
                label="English label"
                type="text"
                required
                disabled={busy}
                value={editLabelEn}
                onChange={(e) => setEditLabelEn(e.target.value)}
              />
              <Input
                label="Tamil label"
                type="text"
                disabled={busy}
                value={editLabelTa}
                onChange={(e) => setEditLabelTa(e.target.value)}
              />
              <div className="grid gap-3 sm:grid-cols-2 items-end">
                <Input
                  label="Sort order"
                  type="number"
                  disabled={busy}
                  value={editSortOrder}
                  onChange={(e) => setEditSortOrder(e.target.value)}
                />
                <label className="flex items-center gap-2 rounded-lg border border-kumo-fill bg-kumo-elevated px-3 py-2 text-xs font-medium text-kumo-strong">
                  <input
                    type="checkbox"
                    checked={editActive}
                    disabled={busy}
                    onChange={(e) => setEditActive(e.target.checked)}
                  />
                  <span>Active item</span>
                </label>
              </div>
              <div className="rounded-lg border border-kumo-fill bg-kumo-elevated p-2.5">
                <label className="mb-1.5 block text-xs font-medium text-kumo-subtle">
                  Activity / Catalogue Image (4:3 Landscape)
                </label>
                <ActivityImageUploader
                  value={editImageUrl}
                  onChange={setEditImageUrl}
                  uploadPath="/admin/catalogues/image"
                  accessToken={accessToken}
                  disabled={busy}
                  compact
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-kumo-fill pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setEditingItem(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" variant="primary" loading={busy} disabled={busy}>
                  Save Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-catalogue-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setDeletingItem(null);
          }}
        >
          <div className="my-auto w-full max-w-md rounded-2xl border border-kumo-fill bg-kumo-base shadow-xl">
            <div className="flex items-center justify-between border-b border-kumo-fill px-5 py-4">
              <h2 id="delete-catalogue-title" className="text-base font-semibold text-kumo-strong">
                Delete Catalogue Item
              </h2>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                aria-label="Close delete catalogue modal"
                disabled={busy}
                onClick={() => setDeletingItem(null)}
              >
                <XIcon size={15} />
              </Button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <p className="text-kumo-default">
                Confirm permanent removal of{' '}
                <strong className="text-kumo-strong">
                  {deletingItem.labelEn} ({deletingItem.code})
                </strong>{' '}
                from {CATEGORY_LABELS[deletingItem.category]}.
              </p>
              {deletingItem.category === 'FARM_CATEGORY' && (deletingItem.usageCount ?? 0) > 0 && (
                <ConsoleAlert
                  variant="error"
                  description={`This farm category is referenced by ${deletingItem.usageCount} farm(s) and cannot be deleted. Use Deactivate instead.`}
                />
              )}
              <div className="flex justify-end gap-2 border-t border-kumo-fill pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setDeletingItem(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  loading={busy}
                  disabled={
                    busy ||
                    (deletingItem.category === 'FARM_CATEGORY' &&
                      (deletingItem.usageCount ?? 0) > 0)
                  }
                  onClick={() => void handleConfirmDelete()}
                >
                  Delete Item
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminCataloguesPage() {
  return (
    <OpsShell mode="admin">
      {({ locale, accessToken, actor, authLoading }) => (
        <AdminCataloguesInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
