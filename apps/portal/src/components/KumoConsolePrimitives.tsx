'use client';

import {
  Badge,
  Banner,
  Button,
  Empty,
  Input,
  LayerCard,
  Loader,
  Surface,
} from '@cloudflare/kumo';
import {
  CheckCircleIcon,
  EyeIcon,
  EyeSlashIcon,
  InfoIcon,
  ShieldWarningIcon,
  WarningCircleIcon,
  WarningIcon,
} from '@phosphor-icons/react';
import type { BookingStatus, DistrictState, FarmStatus, MediaModerationStatus } from '@ttps/shared';
import Link from 'next/link';
import { useState } from 'react';
import type { ChangeEventHandler, ReactNode } from 'react';

export function ConsoleShellFrame({
  children,
  lang,
}: {
  children: ReactNode;
  lang?: string;
}) {
  return (
    <div lang={lang} className="min-h-screen bg-kumo-elevated text-kumo-default">
      {children}
    </div>
  );
}

export function ConsolePageHeader({
  eyebrow,
  title,
  subtitle,
  icon,
  meta,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <Surface className="rounded-xl border border-kumo-fill bg-kumo-base p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          {icon && (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-kumo-fill bg-kumo-elevated text-kumo-strong">
              {icon}
            </div>
          )}
          <div className="space-y-1">
            {eyebrow && (
              <p className="text-xs font-semibold uppercase tracking-wider text-kumo-subtle">
                {eyebrow}
              </p>
            )}
            <h1 className="text-xl font-semibold tracking-tight text-kumo-strong sm:text-2xl">
              {title}
            </h1>
            {subtitle && <p className="max-w-2xl text-sm text-kumo-subtle">{subtitle}</p>}
          </div>
        </div>
        {(meta || actions) && (
          <div className="flex flex-col items-start gap-2 sm:items-end">
            {meta}
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
        )}
      </div>
    </Surface>
  );
}

export function ConsoleSection({
  title,
  description,
  actions,
  children,
  className = '',
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <LayerCard className={`overflow-hidden ${className}`}>
      <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-kumo-strong">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-kumo-subtle">{description}</p>}
        </div>
        {actions}
      </LayerCard.Secondary>
      <LayerCard.Primary className="space-y-4">{children}</LayerCard.Primary>
    </LayerCard>
  );
}

export function ConsoleAlert({
  variant,
  title,
  description,
}: {
  variant: 'error' | 'alert' | 'success' | 'info';
  title?: string;
  description: string;
}) {
  if (variant === 'error') {
    return (
      <Banner
        variant="error"
        icon={<WarningCircleIcon weight="fill" size={18} />}
        title={title ?? 'Error'}
        description={description}
      />
    );
  }
  if (variant === 'alert') {
    return (
      <Banner
        variant="alert"
        icon={<WarningIcon weight="fill" size={18} />}
        title={title ?? 'Notice'}
        description={description}
      />
    );
  }
  if (variant === 'success') {
    return (
      <Banner
        variant="secondary"
        icon={<CheckCircleIcon weight="fill" size={18} className="text-emerald-600" />}
        title={title ?? 'Completed'}
        description={description}
      />
    );
  }
  return (
    <Banner
      variant="default"
      icon={<InfoIcon weight="fill" size={18} />}
      title={title ?? 'Information'}
      description={description}
    />
  );
}

export function ConsoleLoading({ label }: { label: string }) {
  return (
    <Surface className="flex items-center gap-3 rounded-xl border border-kumo-fill bg-kumo-base p-5 text-sm text-kumo-subtle">
      <Loader size="sm" />
      <span>{label}</span>
    </Surface>
  );
}

export function ConsoleEmpty({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Surface className="rounded-xl border border-kumo-fill bg-kumo-base p-4">
      <Empty size="sm" icon={icon} title={title} description={description} contents={action} />
    </Surface>
  );
}

export function ConsoleLinkButton({
  href,
  children,
  variant = 'secondary',
}: {
  href: string;
  children: ReactNode;
  variant?: 'primary' | 'secondary';
}) {
  return (
    <Link
      href={href}
      className={
        variant === 'primary'
          ? 'inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800'
          : 'inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-kumo-fill bg-kumo-base px-3.5 py-1.5 text-xs font-medium text-kumo-default transition hover:bg-kumo-elevated'
      }
    >
      {children}
    </Link>
  );
}

export function ConsolePasswordField({
  label,
  value,
  onChange,
  required,
  minLength,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: ChangeEventHandler<HTMLInputElement>;
  required?: boolean;
  minLength?: number;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input
        label={label}
        type={visible ? 'text' : 'password'}
        required={required}
        minLength={minLength}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        className="w-full pr-10"
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? 'Hide secret characters' : 'Reveal secret characters'}
        aria-pressed={visible}
        className="absolute right-2 bottom-1.5 flex h-7 w-7 items-center justify-center rounded-md text-kumo-subtle transition hover:bg-kumo-elevated hover:text-kumo-strong"
      >
        {visible ? <EyeSlashIcon size={15} /> : <EyeIcon size={15} />}
      </button>
    </div>
  );
}

export function FarmStatusBadge({
  status,
  label,
}: {
  status: FarmStatus;
  label: string;
}) {
  const variant =
    status === 'PUBLISHED' || status === 'APPROVED'
      ? 'green'
      : status === 'SUBMITTED' || status === 'UNDER_REVIEW'
        ? 'blue'
        : status === 'CORRECTION_REQUESTED' || status === 'PAUSED'
          ? 'orange'
          : status === 'REJECTED' || status === 'SUSPENDED'
            ? 'red'
            : 'neutral';
  return <Badge variant={variant}>{label}</Badge>;
}

export function DistrictStateBadge({
  state,
  label,
}: {
  state: DistrictState | string;
  label: string;
}) {
  const variant = state === 'LIVE' ? 'green' : state === 'ONBOARDING' ? 'orange' : 'neutral';
  return <Badge variant={variant}>{label}</Badge>;
}

export function MediaStatusBadge({
  status,
  label,
}: {
  status: MediaModerationStatus;
  label: string;
}) {
  const variant =
    status === 'APPROVED' ? 'green' : status === 'REJECTED' ? 'red' : 'orange';
  return <Badge variant={variant}>{label}</Badge>;
}

export function BookingStatusBadge({ status }: { status: BookingStatus | string }) {
  const variant =
    status === 'CONFIRMED' || status === 'COMPLETED' || status === 'CHECKED_OUT'
      ? 'green'
      : status === 'CHECKED_IN'
        ? 'teal'
        : status === 'PENDING_PAYMENT' || status === 'ARRIVAL_RESERVED'
          ? 'orange'
          : status === 'CANCELLED' || status === 'REFUNDED' || status === 'FAILED'
            ? 'red'
            : 'neutral';
  const labelMap: Record<string, string> = {
    CONFIRMED: 'Confirmed',
    COMPLETED: 'Completed',
    CHECKED_IN: 'Checked In',
    CHECKED_OUT: 'Checked Out',
    PENDING_PAYMENT: 'Pending Payment',
    ARRIVAL_RESERVED: 'Arrival Reserved',
    CANCELLED: 'Cancelled',
    EXPIRED: 'Expired',
    REFUNDED: 'Refunded',
    FAILED: 'Failed',
  };
  return <Badge variant={variant}>{labelMap[status] ?? status}</Badge>;
}

export function PortalAccessDenied({
  title,
  description,
  signedInAs,
  onSwitchAccount,
}: {
  title: string;
  description: string;
  signedInAs?: string | null;
  onSwitchAccount: () => void;
}) {
  return (
    <div className="mx-auto max-w-lg py-10">
      <LayerCard>
        <LayerCard.Secondary className="flex items-center gap-2 text-sm font-semibold text-red-800">
          <ShieldWarningIcon size={18} weight="duotone" />
          <span>{title}</span>
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-4">
          <p className="text-sm text-kumo-default">{description}</p>
          {signedInAs && (
            <p className="font-mono text-xs text-kumo-subtle">Signed in as: {signedInAs}</p>
          )}
          <div className="flex flex-wrap gap-2.5 pt-1">
            <Button type="button" variant="primary" onClick={onSwitchAccount}>
              Sign Out &amp; Switch Account
            </Button>
            <ConsoleLinkButton href="/" variant="secondary">
              Back to Portals
            </ConsoleLinkButton>
          </div>
        </LayerCard.Primary>
      </LayerCard>
    </div>
  );
}
