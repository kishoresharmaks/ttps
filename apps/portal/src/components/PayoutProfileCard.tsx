'use client';

import { Badge, Button, Input, LayerCard } from '@cloudflare/kumo';
import { CheckCircleIcon, CurrencyInrIcon, LockKeyIcon } from '@phosphor-icons/react';
import {
  PAYOUT_PROFILE_METHODS,
  PayoutProfileMethod,
  upsertUserPayoutProfileSchema,
} from '@ttps/shared';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import { ApiErrorPayload, portalApiRequest } from '../lib/portal-api';
import { ConsoleAlert, ConsoleLoading } from './KumoConsolePrimitives';

export interface OwnerPayoutProfileView {
  configured: boolean;
  destinationSummary: string | null;
  profile: {
    id: string;
    preferredMethod: PayoutProfileMethod;
    accountHolderName: string;
    bankName: string | null;
    accountNumber: string | null;
    accountNumberMasked: string | null;
    ifscCode: string | null;
    upiId: string | null;
    panNumber: string | null;
    panMasked: string | null;
    updatedAt: string;
  } | null;
}

export function PayoutProfileCard({ accessToken }: { accessToken: string | null }) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [destinationSummary, setDestinationSummary] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const [preferredMethod, setPreferredMethod] = useState<PayoutProfileMethod>('BANK_TRANSFER');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [upiId, setUpiId] = useState('');
  const [panNumber, setPanNumber] = useState('');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) setLoading(true);
    });
    portalApiRequest<OwnerPayoutProfileView>('/owner/payout-profile', { accessToken })
      .then((res) => {
        if (!active) return;
        setConfigured(res.configured);
        setDestinationSummary(res.destinationSummary);
        if (res.profile) {
          setPreferredMethod(res.profile.preferredMethod);
          setAccountHolderName(res.profile.accountHolderName || '');
          setBankName(res.profile.bankName || '');
          setAccountNumber(res.profile.accountNumber || '');
          setIfscCode(res.profile.ifscCode || '');
          setUpiId(res.profile.upiId || '');
          setPanNumber(res.profile.panNumber || '');
          setUpdatedAt(res.profile.updatedAt);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg((err as ApiErrorPayload).message || 'Unable to load payout profile details.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!accessToken) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const payload = {
      preferredMethod,
      accountHolderName: accountHolderName.trim(),
      bankName: bankName.trim() || null,
      accountNumber: accountNumber.trim() || null,
      ifscCode: ifscCode.trim() ? ifscCode.trim().toUpperCase() : null,
      upiId: upiId.trim() || null,
      panNumber: panNumber.trim() ? panNumber.trim().toUpperCase() : null,
    };

    const parsed = upsertUserPayoutProfileSchema.safeParse(payload);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Check your bank or UPI payout details.');
      return;
    }

    setSaving(true);
    try {
      const updated = await portalApiRequest<OwnerPayoutProfileView>('/owner/payout-profile', {
        method: 'PUT',
        accessToken,
        body: parsed.data,
      });
      setConfigured(updated.configured);
      setDestinationSummary(updated.destinationSummary);
      if (updated.profile) {
        setUpdatedAt(updated.profile.updatedAt);
        setIfscCode(updated.profile.ifscCode || '');
        setPanNumber(updated.profile.panNumber || '');
      }
      setSuccessMsg('Payout receiving details saved. You can now request payouts for completed visits.');
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to save payout details.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <LayerCard>
      <LayerCard.Secondary>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CurrencyInrIcon size={16} className="text-emerald-700" />
            <div>
              <h2 className="text-sm font-semibold text-kumo-strong">
                Payout Receiving Account (Bank / UPI)
              </h2>
              <p className="text-xs text-kumo-subtle">
                Required before sending payout requests to TTPS Finance. Kept private from public listings.
              </p>
            </div>
          </div>
          <Badge variant={configured ? 'green' : 'warning'}>
            {configured ? 'Payout Profile Saved' : 'Setup Required'}
          </Badge>
        </div>
      </LayerCard.Secondary>

      <LayerCard.Primary className="space-y-4">
        {configured && destinationSummary && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
            <div className="flex items-center gap-2">
              <CheckCircleIcon size={16} weight="fill" className="text-emerald-700 shrink-0" />
              <span>
                Active destination: <strong>{destinationSummary}</strong>
              </span>
            </div>
            {updatedAt && (
              <span className="text-[11px] text-emerald-800">
                Updated {new Date(updatedAt).toLocaleDateString()}
              </span>
            )}
          </div>
        )}

        <div className="flex items-start gap-2 rounded-lg border border-kumo-fill bg-kumo-elevated px-3 py-2 text-xs text-kumo-subtle">
          <LockKeyIcon size={15} className="mt-0.5 shrink-0 text-kumo-strong" />
          <span>
            Bank account numbers, IFSC codes, UPI IDs, and PAN numbers are visible only to you and
            MFA-verified TTPS Finance Administrators for payout settlement.
          </span>
        </div>

        {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
        {successMsg && <ConsoleAlert variant="success" description={successMsg} />}

        {loading ? (
          <ConsoleLoading label="Loading payout details..." />
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-sm font-medium text-kumo-strong">
                  Preferred Settlement Method
                </label>
                <select
                  value={preferredMethod}
                  onChange={(e) => setPreferredMethod(e.target.value as PayoutProfileMethod)}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default outline-none focus:border-emerald-700"
                >
                  {PAYOUT_PROFILE_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {method === 'BANK_TRANSFER' ? 'Bank Transfer (NEFT / IMPS)' : 'UPI Instant Transfer'}
                    </option>
                  ))}
                </select>
              </div>

              <Input
                label="Account / Beneficiary Legal Name *"
                type="text"
                required
                placeholder="Name on bank account or UPI"
                value={accountHolderName}
                onChange={(e) => setAccountHolderName(e.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label={preferredMethod === 'BANK_TRANSFER' ? 'Bank Name *' : 'Bank Name (Optional)'}
                type="text"
                required={preferredMethod === 'BANK_TRANSFER'}
                placeholder="e.g. Indian Bank / SBI"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
              />
              <Input
                label={
                  preferredMethod === 'BANK_TRANSFER'
                    ? 'Bank Account Number *'
                    : 'Bank Account Number (Optional)'
                }
                type="text"
                inputMode="numeric"
                required={preferredMethod === 'BANK_TRANSFER'}
                placeholder="9 to 18 digits"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ''))}
              />
              <Input
                label={preferredMethod === 'BANK_TRANSFER' ? 'IFSC Code *' : 'IFSC Code (Optional)'}
                type="text"
                required={preferredMethod === 'BANK_TRANSFER'}
                placeholder="e.g. HDFC0001234"
                value={ifscCode}
                onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label={preferredMethod === 'UPI' ? 'UPI ID *' : 'UPI ID (Optional Backup)'}
                type="text"
                required={preferredMethod === 'UPI'}
                placeholder="e.g. myfarm@okicici"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
              />
              <Input
                label="PAN Number (Optional for Tax / TDS)"
                type="text"
                placeholder="e.g. ABCDE1234F"
                value={panNumber}
                onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
              />
            </div>

            <div className="flex justify-end pt-1">
              <Button type="submit" variant="primary" disabled={saving} loading={saving}>
                {saving ? 'Saving Payout Details...' : 'Save Payout Details'}
              </Button>
            </div>
          </form>
        )}
      </LayerCard.Primary>
    </LayerCard>
  );
}
