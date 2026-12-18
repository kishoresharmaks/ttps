'use client';

import { Button, Input, LayerCard } from '@cloudflare/kumo';
import { UserPlusIcon } from '@phosphor-icons/react';
import { RoleCode, acceptInviteRequestSchema } from '@ttps/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { Suspense, useState } from 'react';
import {
  ConsoleAlert,
  ConsolePasswordField,
} from '../../components/KumoConsolePrimitives';
import {
  ApiErrorPayload,
  portalApiRequest,
  savePortalTokens,
} from '../../lib/portal-api';

function resolveLandingPath(roles: RoleCode[]): string {
  if (roles.includes('ADMIN')) return '/admin';
  if (roles.includes('STAFF')) return '/staff';
  if (roles.includes('DDDP')) return '/dddp';
  if (roles.includes('FRANCHISE_PARTNER')) return '/franchise';
  if (roles.includes('INDEPENDENT_PARTNER')) return '/partner';
  if (roles.includes('FARMER')) return '/farmer';
  return '/';
}

function AcceptInviteForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialToken = searchParams.get('token') ?? '';

  const [token, setToken] = useState(initialToken);
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);

    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    const parsed = acceptInviteRequestSchema.safeParse({
      token: token.trim(),
      password,
      fullName: fullName.trim() || undefined,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid invitation details');
      return;
    }

    setSubmitting(true);
    try {
      const tokens = await portalApiRequest<{ accessToken: string; refreshToken: string }>(
        '/auth/invite/accept',
        { method: 'POST', body: parsed.data }
      );
      savePortalTokens(tokens);

      const me = await portalApiRequest<{ roles: RoleCode[] }>('/auth/me', {
        accessToken: tokens.accessToken,
      });
      router.push(resolveLandingPath(me.roles ?? []));
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to accept invitation');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-kumo-canvas px-4 py-10">
      <div className="mx-auto max-w-md space-y-4">
        <LayerCard>
          <LayerCard.Secondary className="flex items-center gap-2 text-sm font-semibold text-kumo-strong">
            <UserPlusIcon size={18} weight="duotone" className="text-emerald-700" />
            <span>Activate Invited Portal Account</span>
          </LayerCard.Secondary>
          <LayerCard.Primary className="space-y-4">
            <p className="text-sm text-kumo-subtle">
              Enter your invitation token, full name, and choose a password (minimum 8 characters)
              to activate your TTPS portal account.
            </p>

            {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}

            <form onSubmit={handleSubmit} className="space-y-3">
              <Input
                label="Invitation Token"
                type="text"
                required
                placeholder="Paste invitation token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
              <Input
                label="Full Name"
                type="text"
                required
                placeholder="Your full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
              <ConsolePasswordField
                label="Password"
                required
                minLength={8}
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <ConsolePasswordField
                label="Confirm Password"
                required
                minLength={8}
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <Link href="/dddp/login" className="text-xs font-medium text-kumo-subtle hover:underline">
                  Already activated? Sign in
                </Link>
                <Button type="submit" variant="primary" loading={submitting} disabled={submitting}>
                  Activate Account
                </Button>
              </div>
            </form>
          </LayerCard.Primary>
        </LayerCard>
      </div>
    </div>
  );
}

export default function AcceptInvitePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-kumo-subtle">Loading…</div>}>
      <AcceptInviteForm />
    </Suspense>
  );
}
