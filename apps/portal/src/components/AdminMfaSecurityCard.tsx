'use client';

import { Badge, Button, Input } from '@cloudflare/kumo';
import { ShieldCheckIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { ApiErrorPayload, portalApiRequest } from '../lib/portal-api';
import { ConsoleAlert, ConsoleSection } from './KumoConsolePrimitives';
import type { OpsActorProfile } from './OpsShell';

interface MfaSetupResponse {
  secret: string;
  otpauthUri: string;
}

export function AdminMfaSecurityCard({
  accessToken,
  actor,
  onMfaChanged,
}: {
  accessToken: string;
  actor: OpsActorProfile;
  onMfaChanged: () => void;
}) {
  const [setupData, setSetupData] = useState<MfaSetupResponse | null>(null);
  const [enableCode, setEnableCode] = useState('');
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const handleStartSetup = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await portalApiRequest<MfaSetupResponse>('/auth/mfa/setup', {
        method: 'POST',
        accessToken,
      });
      setSetupData(res);
      setEnableCode('');
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: (err as ApiErrorPayload).message || 'Unable to start MFA setup.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleEnable = async () => {
    if (!/^\d{6}$/.test(enableCode.trim())) {
      setFeedback({ kind: 'error', text: 'Enter the 6-digit code from your authenticator app.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await portalApiRequest('/auth/mfa/enable', {
        method: 'POST',
        accessToken,
        body: { code: enableCode.trim() },
      });
      setSetupData(null);
      setEnableCode('');
      setFeedback({ kind: 'success', text: 'MFA is enabled and your session is verified.' });
      onMfaChanged();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: (err as ApiErrorPayload).message || 'Invalid authenticator code.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    if (!disablePassword || !/^\d{6}$/.test(disableCode.trim())) {
      setFeedback({
        kind: 'error',
        text: 'Enter your current password and 6-digit authenticator code to disable MFA.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await portalApiRequest('/auth/mfa/disable', {
        method: 'POST',
        accessToken,
        body: { password: disablePassword, code: disableCode.trim() },
      });
      setDisablePassword('');
      setDisableCode('');
      setFeedback({
        kind: 'success',
        text: 'MFA has been disabled. Protected admin endpoints require re-enrolling MFA on next sign-in.',
      });
      onMfaChanged();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: (err as ApiErrorPayload).message || 'Unable to disable MFA.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConsoleSection
      title="Personal Two-Factor Authentication (TOTP MFA)"
      description="Enable or rotate your authenticator app, or disable MFA after verifying your password and current 6-digit code. Protected admin APIs continue to enforce @RequireMfa()."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <ShieldCheckIcon size={18} />
          <span className="font-medium">Status:</span>
          <Badge variant={actor.mfaEnabled ? 'primary' : 'secondary'}>
            {actor.mfaEnabled ? 'MFA Enabled' : 'MFA Disabled'}
          </Badge>
        </div>

        {feedback ? (
          <ConsoleAlert
            variant={feedback.kind === 'success' ? 'success' : 'error'}
            title={feedback.kind === 'success' ? 'MFA Updated' : 'MFA Error'}
            description={feedback.text}
          />
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="primary" disabled={busy} onClick={() => void handleStartSetup()}>
            {actor.mfaEnabled ? 'Rotate Authenticator Secret' : 'Enable MFA'}
          </Button>
        </div>

        {setupData ? (
          <div className="space-y-3 rounded-lg border border-kumo-fill bg-kumo-tint p-4">
            <p className="text-xs font-medium text-kumo-default">
              Add this key to your authenticator app (Google Authenticator / Authy / 1Password):
            </p>
            <code className="block break-all rounded bg-kumo-base px-3 py-2 text-xs font-mono text-kumo-default">
              {setupData.secret}
            </code>
            <p className="break-all text-[11px] text-kumo-subtle">{setupData.otpauthUri}</p>
            <div className="flex flex-wrap items-end gap-2">
              <div className="w-44">
                <label className="mb-1 block text-xs text-kumo-subtle" htmlFor="admin-mfa-enable-code">
                  6-digit verification code
                </label>
                <Input
                  id="admin-mfa-enable-code"
                  value={enableCode}
                  onChange={(e) => setEnableCode(e.target.value)}
                  placeholder="123456"
                  maxLength={6}
                />
              </div>
              <Button size="sm" variant="primary" disabled={busy} onClick={() => void handleEnable()}>
                Verify &amp; Enable
              </Button>
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => setSetupData(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : null}

        {actor.mfaEnabled ? (
          <div className="space-y-3 rounded-lg border border-red-200 bg-red-50/40 p-4">
            <p className="text-xs font-semibold text-red-900">Disable Personal MFA</p>
            <p className="text-xs text-red-800">
              Disabling MFA clears your TOTP secret and marks all active sessions unverified. You
              will be prompted to re-enroll MFA to access protected admin endpoints.
            </p>
            <div className="flex flex-wrap items-end gap-2">
              <div className="w-56">
                <label className="mb-1 block text-xs text-kumo-subtle" htmlFor="admin-mfa-disable-pw">
                  Current password
                </label>
                <Input
                  id="admin-mfa-disable-pw"
                  type="password"
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
              <div className="w-40">
                <label className="mb-1 block text-xs text-kumo-subtle" htmlFor="admin-mfa-disable-code">
                  6-digit TOTP code
                </label>
                <Input
                  id="admin-mfa-disable-code"
                  value={disableCode}
                  onChange={(e) => setDisableCode(e.target.value)}
                  placeholder="123456"
                  maxLength={6}
                />
              </div>
              <Button
                size="sm"
                variant="destructive"
                disabled={busy}
                onClick={() => void handleDisable()}
              >
                Disable MFA
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </ConsoleSection>
  );
}
