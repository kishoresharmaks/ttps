'use client';

import {
  CheckCircleIcon,
  CoinsIcon,
  PlusIcon,
  ShieldCheckIcon,
} from '@phosphor-icons/react';
import { useCallback, useEffect, useState } from 'react';
import {
  ConsoleAlert,
  ConsoleLoading,
  ConsolePageHeader,
} from '../../../../components/KumoConsolePrimitives';
import { OpsShell } from '../../../../components/OpsShell';
import { portalApiRequest } from '../../../../lib/portal-api';

interface TokenPack {
  id: string;
  name: string;
  description: string | null;
  tokenQuantity: number;
  bonusTokens: number;
  priceInPaise: number;
  currency: string;
  isActive: boolean;
  displayOrder: number;
}

interface WalletRow {
  id: string;
  farmerId: string;
  availableBalance: number;
  bonusBalance: number;
  reservedBalance: number;
  lifetimePurchased: number;
  lifetimeSpent: number;
  farmer: { id: string; fullName: string | null; email: string | null; phone: string | null };
}

interface PurchaseRow {
  id: string;
  paymentProvider: string;
  paymentOrderId: string;
  paymentReference: string | null;
  amountInPaise: number;
  tokensPurchased: number;
  bonusTokens: number;
  paymentStatus: string;
  verificationStatus: string;
  createdAt: string;
  farmer: { id: string; fullName: string | null; email: string | null };
  tokenPack: { id: string; name: string };
}

interface LedgerRow {
  id: string;
  transactionType: string;
  direction: string;
  amount: number;
  availableBalanceAfter: number;
  reservedBalanceAfter: number;
  description: string | null;
  createdAt: string;
  wallet: {
    farmer: { id: string; fullName: string | null; email: string | null };
  };
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function AdminTokensInner({ accessToken }: { accessToken: string }) {
  const [tab, setTab] = useState<'packs' | 'wallets' | 'purchases' | 'ledger'>('packs');
  const [packs, setPacks] = useState<TokenPack[]>([]);
  const [wallets, setWallets] = useState<WalletRow[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // New Token Pack form
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newQty, setNewQty] = useState(200);
  const [newBonus, setNewBonus] = useState(0);
  const [newPriceRupees, setNewPriceRupees] = useState(899);
  const [newOrder, setNewOrder] = useState(4);

  // Adjustment modal
  const [adjTarget, setAdjTarget] = useState<WalletRow | null>(null);
  const [adjDir, setAdjDir] = useState<'CREDIT' | 'DEBIT'>('CREDIT');
  const [adjAmount, setAdjAmount] = useState(50);
  const [adjBonus, setAdjBonus] = useState(true);
  const [adjReason, setAdjReason] = useState('');
  const [adjRef, setAdjRef] = useState('');
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [p, w, pr, l] = await Promise.all([
        portalApiRequest<TokenPack[]>('/admin/monetization/token-packs', { accessToken }),
        portalApiRequest<WalletRow[]>('/admin/monetization/wallets', { accessToken }),
        portalApiRequest<PurchaseRow[]>('/admin/monetization/purchases', { accessToken }),
        portalApiRequest<LedgerRow[]>('/admin/monetization/ledger', { accessToken }),
      ]);
      setPacks(p ?? []);
      setWallets(w ?? []);
      setPurchases(pr ?? []);
      setLedger(l ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load token management data');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    queueMicrotask(() => { void loadAll(); });
  }, [loadAll]);

  async function createPack(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await portalApiRequest('/admin/monetization/token-packs', {
        method: 'POST',
        accessToken,
        body: {
          name: newName.trim(),
          description: newDesc.trim() || undefined,
          tokenQuantity: Number(newQty),
          bonusTokens: Number(newBonus),
          priceInPaise: Math.round(Number(newPriceRupees) * 100),
          currency: 'INR',
          isActive: true,
          displayOrder: Number(newOrder),
        },
      });
      setNewName('');
      setNewDesc('');
      setSuccess('Token package created and published.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create token pack');
    } finally {
      setBusy(false);
    }
  }

  async function togglePackActive(pack: TokenPack) {
    setBusy(true);
    setError(null);
    try {
      await portalApiRequest(`/admin/monetization/token-packs/${pack.id}`, {
        method: 'PATCH',
        accessToken,
        body: { isActive: !pack.isActive },
      });
      setSuccess(`${pack.name} ${pack.isActive ? 'deactivated' : 'activated'}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update pack');
    } finally {
      setBusy(false);
    }
  }

  async function submitAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!adjTarget || !adjReason.trim()) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await portalApiRequest('/admin/monetization/adjustments', {
        method: 'POST',
        accessToken,
        body: {
          farmerId: adjTarget.farmerId,
          direction: adjDir,
          amount: Number(adjAmount),
          reason: adjReason.trim(),
          reference: adjRef.trim() || undefined,
          isBonus: adjDir === 'CREDIT' ? adjBonus : false,
        },
      });
      setSuccess(
        `Audited ${adjDir.toLowerCase()} of ${adjAmount} tokens applied to ${adjTarget.farmer.fullName || adjTarget.farmer.email}.`
      );
      setAdjTarget(null);
      setAdjReason('');
      setAdjRef('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Adjustment failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 pb-12">
      <ConsolePageHeader
        title="Token Management"
        subtitle="Configure prepaid non-expiring token packages, audit farmer purchases, and apply strictly audited wallet adjustments."
      />

      {error ? <ConsoleAlert variant="error" description={error} /> : null}
      {success ? <ConsoleAlert variant="success" description={success} /> : null}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['packs', `Token Packages (${packs.length})`],
            ['wallets', `Farmer Wallets (${wallets.length})`],
            ['purchases', `Razorpay Purchases (${purchases.length})`],
            ['ledger', `Token Ledger (${ledger.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              tab === key
                ? 'bg-[#1F4E3D] text-white'
                : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <ConsoleLoading label="Loading monetization data..." />
      ) : tab === 'packs' ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {packs.map((pack) => (
              <div
                key={pack.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-neutral-200 bg-white p-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-neutral-900">{pack.name}</h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        pack.isActive
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-neutral-100 text-neutral-600'
                      }`}
                    >
                      {pack.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-neutral-600">
                    {pack.tokenQuantity} base + {pack.bonusTokens} bonus ={' '}
                    <strong>{pack.tokenQuantity + pack.bonusTokens} tokens</strong> •{' '}
                    <strong>{formatInr(pack.priceInPaise)}</strong>
                  </p>
                  {pack.description ? (
                    <p className="mt-1 text-xs text-neutral-500">{pack.description}</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void togglePackActive(pack)}
                  className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
                >
                  {pack.isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            ))}
          </div>

          <form
            onSubmit={createPack}
            className="space-y-3 rounded-xl border border-neutral-200 bg-white p-5"
          >
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-neutral-900">
              <PlusIcon size={15} weight="bold" />
              New Token Package
            </h2>
            <label className="block text-xs font-medium text-neutral-700">
              Package Name
              <input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., Harvest Booster"
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-neutral-700">
              Description
              <input
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Short summary for farmers"
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-medium text-neutral-700">
                Base Tokens
                <input
                  type="number"
                  min={1}
                  required
                  value={newQty}
                  onChange={(e) => setNewQty(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-2.5 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-neutral-700">
                Bonus Tokens
                <input
                  type="number"
                  min={0}
                  value={newBonus}
                  onChange={(e) => setNewBonus(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-2.5 py-1.5 text-sm"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-medium text-neutral-700">
                Price (INR ₹)
                <input
                  type="number"
                  min={1}
                  required
                  value={newPriceRupees}
                  onChange={(e) => setNewPriceRupees(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-2.5 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-neutral-700">
                Display Order
                <input
                  type="number"
                  min={0}
                  value={newOrder}
                  onChange={(e) => setNewOrder(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-2.5 py-1.5 text-sm"
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#1F4E3D] py-2 text-sm font-semibold text-white hover:bg-[#173B2E] disabled:opacity-60"
            >
              Create Package
            </button>
          </form>
        </div>
      ) : tab === 'wallets' ? (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white p-4">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
                <th className="py-2 pr-3 font-medium">Farmer</th>
                <th className="py-2 pr-3 text-right font-medium">Available</th>
                <th className="py-2 pr-3 text-right font-medium">Reserved</th>
                <th className="py-2 pr-3 text-right font-medium">Purchased</th>
                <th className="py-2 pr-3 text-right font-medium">Spent</th>
                <th className="py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {wallets.map((w) => (
                <tr key={w.id}>
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-neutral-900">
                      {w.farmer.fullName || 'Farmer'}
                    </div>
                    <div className="text-xs text-neutral-500">
                      {w.farmer.email || w.farmer.phone || w.farmerId}
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 text-right font-semibold text-emerald-700">
                    {w.availableBalance}
                  </td>
                  <td className="py-2.5 pr-3 text-right">{w.reservedBalance}</td>
                  <td className="py-2.5 pr-3 text-right">{w.lifetimePurchased}</td>
                  <td className="py-2.5 pr-3 text-right">{w.lifetimeSpent}</td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setAdjTarget(w);
                        setAdjDir('CREDIT');
                        setAdjAmount(50);
                        setAdjReason('');
                      }}
                      className="rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-medium hover:bg-neutral-50"
                    >
                      Audited Adjust
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : tab === 'purchases' ? (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white p-4">
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
                <th className="py-2 pr-3 font-medium">Date</th>
                <th className="py-2 pr-3 font-medium">Farmer</th>
                <th className="py-2 pr-3 font-medium">Pack</th>
                <th className="py-2 pr-3 font-medium">Payment Ref</th>
                <th className="py-2 pr-3 text-right font-medium">Amount</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 text-right font-medium">Tokens</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {purchases.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 pr-3 text-xs text-neutral-600">
                    {new Date(p.createdAt).toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 pr-3 text-xs">
                    {p.farmer.fullName || p.farmer.email || '—'}
                  </td>
                  <td className="py-2.5 pr-3 text-xs font-medium">{p.tokenPack.name}</td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-neutral-600">
                    {p.paymentReference || p.paymentOrderId}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-medium">
                    {formatInr(p.amountInPaise)}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold">
                      {p.paymentStatus} / {p.verificationStatus}
                    </span>
                  </td>
                  <td className="py-2.5 text-right text-xs font-semibold text-emerald-700">
                    +{p.tokensPurchased + p.bonusTokens}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white p-4">
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
                <th className="py-2 pr-3 font-medium">Date</th>
                <th className="py-2 pr-3 font-medium">Farmer</th>
                <th className="py-2 pr-3 font-medium">Type</th>
                <th className="py-2 pr-3 font-medium">Description</th>
                <th className="py-2 pr-3 text-right font-medium">Tokens</th>
                <th className="py-2 text-right font-medium">Avail / Res</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {ledger.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 pr-3 text-xs text-neutral-600">
                    {new Date(l.createdAt).toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 pr-3 text-xs">
                    {l.wallet.farmer.fullName || l.wallet.farmer.email}
                  </td>
                  <td className="py-2.5 pr-3 text-xs font-medium">{l.transactionType}</td>
                  <td className="max-w-xs py-2.5 pr-3 text-xs text-neutral-600">
                    {l.description || '—'}
                  </td>
                  <td
                    className={`py-2.5 pr-3 text-right font-semibold ${
                      l.direction === 'CREDIT' ? 'text-emerald-700' : 'text-neutral-900'
                    }`}
                  >
                    {l.direction === 'CREDIT' ? '+' : '-'}
                    {l.amount}
                  </td>
                  <td className="py-2.5 text-right text-xs text-neutral-600">
                    {l.availableBalanceAfter} / {l.reservedBalanceAfter}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {adjTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitAdjustment}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl"
          >
            <h3 className="flex items-center gap-1.5 text-base font-bold text-neutral-900">
              <ShieldCheckIcon size={18} weight="duotone" className="text-[#1F4E3D]" />
              Audited Token Adjustment
            </h3>
            <p className="text-xs text-neutral-600">
              Farmer: <strong>{adjTarget.farmer.fullName || adjTarget.farmer.email}</strong>{' '}
              (Available: {adjTarget.availableBalance})
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-medium">
                Direction
                <select
                  value={adjDir}
                  onChange={(e) => setAdjDir(e.target.value as 'CREDIT' | 'DEBIT')}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-2.5 py-2 text-sm"
                >
                  <option value="CREDIT">Credit (+)</option>
                  <option value="DEBIT">Debit (-)</option>
                </select>
              </label>
              <label className="text-xs font-medium">
                Tokens
                <input
                  type="number"
                  min={1}
                  required
                  value={adjAmount}
                  onChange={(e) => setAdjAmount(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-2.5 py-2 text-sm"
                />
              </label>
            </div>
            {adjDir === 'CREDIT' ? (
              <label className="flex items-center gap-2 text-xs text-neutral-700">
                <input
                  type="checkbox"
                  checked={adjBonus}
                  onChange={(e) => setAdjBonus(e.target.checked)}
                />
                Track as bonus credit (separate from purchased tokens)
              </label>
            ) : null}
            <label className="block text-xs font-medium">
              Mandatory Reason (stored in Audit Log)
              <textarea
                required
                minLength={3}
                rows={2}
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="Explain why this adjustment is issued"
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium">
              Reference (optional)
              <input
                value={adjRef}
                onChange={(e) => setAdjRef(e.target.value)}
                placeholder="e.g., TICKET-123"
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjTarget(null)}
                className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1 rounded-lg bg-[#1F4E3D] px-4 py-2 text-sm font-semibold text-white"
              >
                <CheckCircleIcon size={15} />
                Apply Adjustment
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

export default function AdminMonetizationTokensPage() {
  return (
    <OpsShell mode="admin">
      {({ accessToken }) => (accessToken ? <AdminTokensInner accessToken={accessToken} /> : null)}
    </OpsShell>
  );
}
