'use client';

import { Button, Input, LayerCard } from '@cloudflare/kumo';
import { ArrowLeftIcon, CheckCircleIcon, EnvelopeSimpleIcon } from '@phosphor-icons/react';
import { emailVerificationConfirmSchema, emailVerificationRequestSchema } from '@ttps/shared';
import { useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { Suspense, useCallback, useState } from 'react';
import { ConsoleAlert, ConsoleLinkButton } from '../../components/KumoConsolePrimitives';
import { ApiErrorPayload, portalApiRequest } from '../../lib/portal-api';

function PortalVerifyEmailInner() {
  const searchParams = useSearchParams();
  const queryToken = searchParams.get('token')?.trim() ?? '';

  const [token, setToken] = useState(queryToken);
  const [resendEmail, setResendEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const confirmToken = useCallback(async (candidate: string) => {
    const parsed = emailVerificationConfirmSchema.safeParse({ token: candidate.trim() });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Enter a valid verification token');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest('/auth/email-verification/confirm', {
        method: 'POST',
        body: parsed.data,
      });
      setVerified(true);
      setStatusMsg('Email address confirmed successfully.');
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Verification failed');
    } finally {
      setBusy(false);
    }
  }, []);

  async function handleConfirmSubmit(event: FormEvent) {
    event.preventDefault();
    await confirmToken(token);
  }

  async function handleResendSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const parsed = emailVerificationRequestSchema.safeParse({ email: resendEmail.trim() });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Enter a valid email address');
      return;
    }
    setBusy(true);
    try {
      await portalApiRequest('/auth/email-verification/request', {
        method: 'POST',
        body: parsed.data,
      });
      setStatusMsg('If a matching unverified account exists, a verification link has been queued.');
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to queue verification email');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-kumo-elevated px-4 py-12 text-kumo-default">
      <main className="mx-auto max-w-lg space-y-4">
        <ConsoleLinkButton href="/" variant="secondary">
          <ArrowLeftIcon size={14} />
          <span>Back to Portals</span>
        </ConsoleLinkButton>

        <LayerCard>
          <LayerCard.Secondary className="flex items-center gap-2 text-sm font-semibold text-kumo-strong">
            <EnvelopeSimpleIcon size={18} weight="duotone" className="text-emerald-700" />
            <span>Verify Portal Account Email</span>
          </LayerCard.Secondary>
          <LayerCard.Primary className="space-y-4">
            {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
            {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

            {verified ? (
              <div className="space-y-3 text-center py-2">
                <CheckCircleIcon size={36} weight="duotone" className="mx-auto text-emerald-700" />
                <p className="text-xs text-kumo-subtle">
                  Your portal email verification is complete. You may return to your workspace login.
                </p>
                <ConsoleLinkButton href="/" variant="primary">
                  Open Role Workspace
                </ConsoleLinkButton>
              </div>
            ) : (
              <>
                <form onSubmit={handleConfirmSubmit} className="space-y-3">
                  <Input
                    label="Verification Token"
                    type="text"
                    required
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="Paste verification token"
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={busy}
                    loading={busy}
                    className="w-full"
                  >
                    Confirm Email Verification
                  </Button>
                </form>

                <form
                  onSubmit={handleResendSubmit}
                  className="space-y-3 border-t border-kumo-fill pt-4"
                >
                  <Input
                    label="Need a new verification link? Enter email"
                    type="email"
                    required
                    value={resendEmail}
                    onChange={(e) => setResendEmail(e.target.value)}
                    placeholder="user@example.com"
                  />
                  <Button type="submit" variant="secondary" disabled={busy} className="w-full">
                    Request Verification Link
                  </Button>
                </form>
              </>
            )}
          </LayerCard.Primary>
        </LayerCard>
      </main>
    </div>
  );
}

export default function PortalVerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-kumo-base" />}>
      <PortalVerifyEmailInner />
    </Suspense>
  );
}
