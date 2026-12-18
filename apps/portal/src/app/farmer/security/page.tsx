'use client';

import { Badge, Button, ClipboardText, Input, LayerCard } from '@cloudflare/kumo';
import {
  ArrowLeftIcon,
  EnvelopeSimpleIcon,
  KeyIcon,
  LockKeyIcon,
  ShieldCheckIcon,
  SignOutIcon,
} from '@phosphor-icons/react';
import { SupportedLocale, changePasswordSchema } from '@ttps/shared';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import { FarmerShell } from '../../../components/FarmerShell';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsolePasswordField,
} from '../../../components/KumoConsolePrimitives';
import { ApiErrorPayload, PortalActorSummary, portalApiRequest } from '../../../lib/portal-api';
import { usePortalSession } from '../../../lib/use-portal-session';

interface FarmerAccountMeta {
  user: {
    email: string | null;
    phone: string | null;
    emailVerified: boolean;
    phoneVerified: boolean;
  };
}

function FarmerSecurityInner({
  accessToken,
  actor,
  refreshAuth,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
  actor: PortalActorSummary | null;
  refreshAuth: () => void;
}) {
  const router = useRouter();
  const { logout } = usePortalSession();
  const [accountMeta, setAccountMeta] = useState<FarmerAccountMeta | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(false);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // Optional 2FA setup state
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [busySecurity, setBusySecurity] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoadingMeta(true);
        return portalApiRequest<FarmerAccountMeta>('/farmer/profile', { accessToken });
      })
      .then((res) => {
        if (active) setAccountMeta(res);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoadingMeta(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken]);

  async function handlePasswordSubmit(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setErrorMsg(null);
    setStatusMsg(null);

    if (newPassword !== confirmPassword) {
      setErrorMsg('New password and confirmation do not match.');
      return;
    }

    const parsed = changePasswordSchema.safeParse({ currentPassword, newPassword });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid password details');
      return;
    }

    setSavingPassword(true);
    try {
      const res = await portalApiRequest<{ changed: true; otherSessionsRevoked: number }>(
        '/auth/change-password',
        { method: 'POST', accessToken, body: parsed.data }
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setStatusMsg(
        `Password updated. ${res.otherSessionsRevoked} other signed-in device session(s) signed out automatically.`
      );
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Could not update password');
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleResendEmail() {
    if (!accessToken) return;
    setBusySecurity(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest('/auth/email-verification/resend', {
        method: 'POST',
        accessToken,
      });
      setStatusMsg('Verification email sent. Open the link inside to confirm your email address.');
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to send verification email');
    } finally {
      setBusySecurity(false);
    }
  }

  async function handleStartMfaSetup() {
    if (!accessToken) return;
    setBusySecurity(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await portalApiRequest<{ secret: string; otpauthUri: string }>(
        '/auth/mfa/setup',
        { method: 'POST', accessToken }
      );
      setMfaSetup(res);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Could not initialize 2FA setup');
    } finally {
      setBusySecurity(false);
    }
  }

  async function handleEnableMfa(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setBusySecurity(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest('/auth/mfa/enable', {
        method: 'POST',
        accessToken,
        body: { code: mfaCode.trim() },
      });
      setMfaSetup(null);
      setMfaCode('');
      refreshAuth();
      setStatusMsg('Two-factor authenticator protection is now enabled for your account.');
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Invalid 6-digit code');
    } finally {
      setBusySecurity(false);
    }
  }

  async function handleSignOutAllDevices() {
    if (!accessToken) return;
    setBusySecurity(true);
    setErrorMsg(null);
    try {
      await portalApiRequest('/auth/logout-all', {
        method: 'POST',
        accessToken,
      });
      await logout();
      router.replace('/farmer/login');
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Could not sign out all devices');
      setBusySecurity(false);
    }
  }

  if (!accessToken) return <ConsoleLoading label="Loading security controls..." />;

  const emailVerified = accountMeta?.user.emailVerified ?? false;
  const userEmail = accountMeta?.user.email ?? actor?.email ?? null;
  const mfaEnabled = Boolean(actor?.mfaEnabled);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <ConsolePageHeader
        eyebrow="Account Protection"
        title="Password & Account Security"
        subtitle="Verify your email address, update your password, enable optional 2-step authenticator security, or sign out all devices."
        icon={<LockKeyIcon size={20} weight="duotone" />}
        actions={
          <ConsoleLinkButton href="/farmer/profile" variant="secondary">
            <ArrowLeftIcon size={14} />
            <span>Back to Profile</span>
          </ConsoleLinkButton>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}
      {loadingMeta && <ConsoleLoading label="Checking verification status..." />}

      {/* 1. Verification Status */}
      <LayerCard>
        <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-kumo-strong">
          <div className="flex items-center gap-2">
            <EnvelopeSimpleIcon size={16} weight="duotone" className="text-emerald-700" />
            <span>Contact Verification</span>
          </div>
          {userEmail && (
            <Badge variant={emailVerified ? 'green' : 'orange'}>
              {emailVerified ? 'Email Verified' : 'Email Pending Verification'}
            </Badge>
          )}
        </LayerCard.Secondary>
        <LayerCard.Primary className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <p className="font-medium text-kumo-strong">
              {userEmail || accountMeta?.user.phone || 'Signed-in farmer account'}
            </p>
            <p className="mt-0.5 text-kumo-subtle">
              {userEmail
                ? emailVerified
                  ? 'Your recovery and notification email address is confirmed.'
                  : 'Verify your email so you can receive farm approval updates and reset forgotten passwords.'
                : 'Add a recovery email on your Profile page if you want email alerts and password recovery.'}
            </p>
          </div>
          {userEmail && !emailVerified && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busySecurity}
              loading={busySecurity}
              onClick={() => void handleResendEmail()}
            >
              Send Verification Email
            </Button>
          )}
        </LayerCard.Primary>
      </LayerCard>

      {/* 2. Change Password */}
      <LayerCard>
        <LayerCard.Secondary className="flex items-center gap-2 text-sm font-semibold text-kumo-strong">
          <KeyIcon size={16} weight="duotone" className="text-emerald-700" />
          <span>Change Password</span>
        </LayerCard.Secondary>
        <LayerCard.Primary>
          <form onSubmit={handlePasswordSubmit} className="space-y-3">
            <ConsolePasswordField
              label="Current Password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <ConsolePasswordField
                label="New Password (min 8 characters)"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <ConsolePasswordField
                label="Confirm New Password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            <p className="text-xs text-kumo-subtle">
              Changing your password keeps this session open and automatically signs out all other phones or browsers.
            </p>
            <Button
              type="submit"
              variant="primary"
              loading={savingPassword}
              disabled={savingPassword}
            >
              Update Password
            </Button>
          </form>
        </LayerCard.Primary>
      </LayerCard>

      {/* 3. Optional 2-Step Authenticator */}
      <LayerCard>
        <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-kumo-strong">
          <div className="flex items-center gap-2">
            <ShieldCheckIcon size={16} weight="duotone" className="text-emerald-700" />
            <span>Two-Factor Authentication (Authenticator App)</span>
          </div>
          <Badge variant={mfaEnabled ? 'green' : 'neutral'}>
            {mfaEnabled ? 'Enabled' : 'Optional · Not Enabled'}
          </Badge>
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-3 text-xs">
          <p className="text-kumo-subtle">
            Protect your farm bookings and payout settings with a 6-digit authenticator code (Google Authenticator, 1Password, or Bitwarden) at sign-in.
          </p>

          {!mfaSetup ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busySecurity}
              onClick={() => void handleStartMfaSetup()}
            >
              {mfaEnabled ? 'Rotate Authenticator Secret' : 'Set Up 2FA Authenticator'}
            </Button>
          ) : (
            <form
              onSubmit={handleEnableMfa}
              className="space-y-3 rounded-xl border border-kumo-fill bg-kumo-elevated p-4"
            >
              <div className="space-y-1">
                <div className="font-semibold text-kumo-strong">
                  1. Add this key to your authenticator app
                </div>
                <ClipboardText text={mfaSetup.secret} />
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <Input
                  label="2. Enter 6-digit verification code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  placeholder="123456"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                />
                <Button type="submit" size="sm" variant="primary" disabled={busySecurity}>
                  Verify &amp; Enable 2FA
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setMfaSetup(null);
                    setMfaCode('');
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </LayerCard.Primary>
      </LayerCard>

      {/* 4. Session Revocation */}
      <LayerCard>
        <LayerCard.Secondary className="flex items-center gap-2 text-sm font-semibold text-kumo-strong">
          <SignOutIcon size={16} weight="duotone" className="text-red-700" />
          <span>Active Sessions</span>
        </LayerCard.Secondary>
        <LayerCard.Primary className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <p className="max-w-lg text-kumo-subtle">
            If you used a shared phone or lost a device, revoke every active session across all browsers and phones immediately.
          </p>
          <Button
            type="button"
            size="sm"
            variant="secondary-destructive"
            disabled={busySecurity}
            icon={<SignOutIcon size={14} />}
            onClick={() => void handleSignOutAllDevices()}
          >
            Sign Out All Devices
          </Button>
        </LayerCard.Primary>
      </LayerCard>
    </div>
  );
}

export default function FarmerSecurityPage() {
  return (
    <FarmerShell>
      {({ locale, accessToken, actor, refreshAuth }) => (
        <FarmerSecurityInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          refreshAuth={refreshAuth}
        />
      )}
    </FarmerShell>
  );
}
