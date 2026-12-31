'use client';

import { Button, Input } from '@cloudflare/kumo';
import { UploadSimpleIcon } from '@phosphor-icons/react';
import { DEFAULT_SITE_BRANDING, SiteBrandingConfigDto } from '@ttps/shared';
import type { ChangeEvent, FormEvent } from 'react';
import { useEffect, useState } from 'react';
import {
  ConsoleAlert,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { TtpsLogoMark } from '../../../components/TtpsLogoMark';
import { ApiErrorPayload, getApiBaseUrl, portalApiRequest } from '../../../lib/portal-api';

function resolvePreviewUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  return `${getApiBaseUrl().replace(/\/+$/, '')}${url.startsWith('/') ? '' : '/'}${url}`;
}

function AdminBrandingInner({
  accessToken,
  actor,
  authLoading,
}: {
  accessToken: string | null;
  actor: OpsActorProfile | null;
  authLoading: boolean;
}) {
  const [form, setForm] = useState<SiteBrandingConfigDto>(DEFAULT_SITE_BRANDING);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<'logoUrl' | 'faviconUrl' | 'ogImageUrl' | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    let active = true;
    queueMicrotask(() => { if (active) setLoading(true); });
    portalApiRequest<SiteBrandingConfigDto>('/admin/site-branding', { accessToken })
      .then((res) => {
        if (active && res) setForm(res);
      })
      .catch(() => {
        // Leave defaults editable
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified]);

  if (authLoading) return <ConsoleLoading label="Verifying admin session…" />;
  if (!accessToken || !actor || !actor.mfaVerified) {
    return <ConsoleLoading label="Redirecting to sign in…" />;
  }

  const handleUpload = async (
    field: 'logoUrl' | 'faviconUrl' | 'ogImageUrl',
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingField(field);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${getApiBaseUrl().replace(/\/+$/, '')}/admin/site-branding/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: fd,
      });
      const json = (await res.json().catch(() => ({}))) as { url?: string; message?: string };
      if (!res.ok || !json.url) {
        throw new Error(json.message || 'Image upload failed.');
      }
      setForm((prev) => ({ ...prev, [field]: json.url ?? null }));
      setFeedback({
        kind: 'success',
        text: 'Image uploaded. Click "Save Branding & SEO" to publish it.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to upload file.',
      });
    } finally {
      setUploadingField(null);
      event.target.value = '';
    }
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await portalApiRequest<SiteBrandingConfigDto>('/admin/site-branding', {
        method: 'PUT',
        accessToken,
        body: {
          siteTitle: form.siteTitle,
          portalTitle: form.portalTitle,
          metaDescription: form.metaDescription,
          metaKeywords: form.metaKeywords ?? '',
          logoUrl: form.logoUrl ?? '',
          faviconUrl: form.faviconUrl ?? '',
          ogImageUrl: form.ogImageUrl ?? '',
          canonicalBaseUrl: form.canonicalBaseUrl ?? '',
        },
      });
      setForm(updated);
      setFeedback({
        kind: 'success',
        text: 'Branding & SEO settings saved. Changes take effect immediately on page refresh.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: (err as ApiErrorPayload).message || 'Could not save branding settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Site Branding & SEO"
        subtitle="Manage TTPS title, description, keywords, canonical URL, logo, favicon, and social share image for both thathathotam.com and identity.thathathotam.com."
      />

      {feedback ? (
        <ConsoleAlert
          variant={feedback.kind === 'success' ? 'success' : 'error'}
          title={feedback.kind === 'success' ? 'Saved' : 'Error'}
          description={feedback.text}
        />
      ) : null}

      {loading ? (
        <ConsoleLoading label="Loading branding settings…" />
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          <ConsoleSection title="Search & Metadata (SEO)" description="Applied dynamically to <title>, <meta description>, <meta keywords>, and OpenGraph tags.">
            <div className="grid gap-4 md:grid-cols-2">
              <Input
                label="Customer Website Title"
                required
                value={form.siteTitle}
                onChange={(e) => setForm((p) => ({ ...p, siteTitle: e.target.value }))}
              />
              <Input
                label="Identity Portal Title"
                required
                value={form.portalTitle}
                onChange={(e) => setForm((p) => ({ ...p, portalTitle: e.target.value }))}
              />
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-medium text-kumo-default" htmlFor="meta-desc">
                  Meta Description
                </label>
                <textarea
                  id="meta-desc"
                  required
                  rows={3}
                  value={form.metaDescription}
                  onChange={(e) => setForm((p) => ({ ...p, metaDescription: e.target.value }))}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
                />
              </div>
              <Input
                label="Meta Keywords (comma-separated)"
                value={form.metaKeywords ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, metaKeywords: e.target.value }))}
                placeholder="TTPS, Tamil Nadu farm visits, rural tourism"
              />
              <Input
                label="Canonical Base URL"
                value={form.canonicalBaseUrl ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, canonicalBaseUrl: e.target.value }))}
                placeholder="https://thathathotam.com"
              />
            </div>
          </ConsoleSection>

          <ConsoleSection title="Logo, Favicon & OG Image" description="Paste an HTTPS URL / relative path, or upload a PNG, JPEG, or WebP file (max 2 MB).">
            <div className="grid gap-5 md:grid-cols-3">
              {(
                [
                  { field: 'logoUrl', label: 'Brand Logo', hint: 'Square mark (recommended 256×256 PNG)' },
                  { field: 'faviconUrl', label: 'Favicon', hint: '32×32 or 64×64 PNG' },
                  { field: 'ogImageUrl', label: 'OpenGraph Share Image', hint: '1200×630 PNG/JPG' },
                ] as const
              ).map(({ field, label, hint }) => {
                const preview = resolvePreviewUrl(form[field]);
                return (
                  <div key={field} className="space-y-3 rounded-xl border border-kumo-fill bg-kumo-tint/50 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-kumo-default">{label}</p>
                        <p className="text-[11px] text-kumo-subtle">{hint}</p>
                      </div>
                      {field === 'logoUrl' ? (
                        <TtpsLogoMark logoUrl={preview} size={40} />
                      ) : preview ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={preview}
                          alt={label}
                          className="h-10 w-10 rounded-lg border border-kumo-fill object-cover"
                        />
                      ) : null}
                    </div>
                    <Input
                      label="Image URL"
                      value={form[field] ?? ''}
                      onChange={(e) => setForm((p) => ({ ...p, [field]: e.target.value || null }))}
                      placeholder="/media/files/branding/... or https://..."
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-kumo-fill bg-kumo-base px-3 py-1.5 text-xs font-medium text-kumo-default hover:bg-kumo-tint">
                      <UploadSimpleIcon size={14} />
                      <span>{uploadingField === field ? 'Uploading…' : 'Upload File'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        disabled={uploadingField !== null}
                        onChange={(e) => void handleUpload(field, e)}
                      />
                    </label>
                  </div>
                );
              })}
            </div>
          </ConsoleSection>

          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary" loading={saving} disabled={saving}>
              Save Branding &amp; SEO
            </Button>
            {form.updatedAt ? (
              <span className="text-xs text-kumo-subtle">
                Last saved: {new Date(form.updatedAt).toLocaleString()}
              </span>
            ) : null}
          </div>
        </form>
      )}
    </div>
  );
}

export default function AdminBrandingPage() {
  return (
    <OpsShell mode="admin">
      {({ accessToken, actor, authLoading }) => (
        <AdminBrandingInner
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
