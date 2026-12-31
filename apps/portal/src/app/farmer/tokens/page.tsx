'use client';

import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  CoinsIcon,
  CreditCardIcon,
  MegaphoneIcon,
  PlusCircleIcon,
  ShieldCheckIcon,
  SparkleIcon,
  WalletIcon,
} from '@phosphor-icons/react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { FarmerShell } from '../../../components/FarmerShell';
import {
  ConsoleAlert,
  ConsoleLoading,
  ConsolePageHeader,
} from '../../../components/KumoConsolePrimitives';
import { PortalActorSummary, portalApiRequest } from '../../../lib/portal-api';
import { openRazorpayTokenCheckout } from '../../../lib/razorpay-token-checkout';

interface WalletLedgerEntry {
  id: string;
  transactionType: string;
  direction: 'CREDIT' | 'DEBIT';
  amount: number;
  availableBalanceAfter: number;
  reservedBalanceAfter: number;
  referenceType: string | null;
  referenceId: string | null;
  description: string | null;
  createdAt: string;
}

interface WalletSummary {
  id: string;
  availableBalance: number;
  bonusBalance: number;
  reservedBalance: number;
  lifetimePurchased: number;
  lifetimeSpent: number;
  activeCampaignsCount: number;
  recentLedger: WalletLedgerEntry[];
}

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

interface CreateOrderResponse {
  purchase: {
    id: string;
    paymentOrderId: string;
    amountInPaise: number;
    currency: string;
    tokensPurchased: number;
    bonusTokens: number;
  };
  checkout: {
    provider: 'RAZORPAY' | 'SANDBOX' | 'OFFLINE';
    orderId: string;
    amountPaise: number;
    currency: string;
    keyId: string | null;
  };
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function formatLedgerLabel(type: string): string {
  switch (type) {
    case 'PURCHASE_CREDIT':
      return 'Token Purchase';
    case 'CAMPAIGN_RESERVATION':
      return 'Campaign Reserved';
    case 'CAMPAIGN_DAILY_SETTLEMENT':
      return 'Daily Campaign Spend';
    case 'CAMPAIGN_REFUND':
      return 'Cancellation Refund';
    case 'ADMIN_CREDIT':
      return 'Admin Credit';
    case 'ADMIN_DEBIT':
      return 'Admin Debit';
    case 'PAYMENT_REVERSAL':
      return 'Payment Reversal';
    default:
      return type;
  }
}

function TokenWalletInner({
  accessToken,
  actor,
}: {
  accessToken: string;
  actor: PortalActorSummary | null;
}) {
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [packs, setPacks] = useState<TokenPack[]>([]);
  const [transactions, setTransactions] = useState<WalletLedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [buyingPackId, setBuyingPackId] = useState<string | null>(null);
  const [selectedPack, setSelectedPack] = useState<TokenPack | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [w, p, t] = await Promise.all([
        portalApiRequest<WalletSummary>('/farmer/tokens/wallet', { accessToken }),
        portalApiRequest<TokenPack[]>('/farmer/tokens/packs', { accessToken }),
        portalApiRequest<WalletLedgerEntry[]>('/farmer/tokens/transactions?limit=100', {
          accessToken,
        }),
      ]);
      setWallet(w);
      setPacks(p ?? []);
      setTransactions(t ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load token wallet');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    queueMicrotask(() => { void loadData(); });
  }, [loadData]);

  async function handleConfirmPurchase(pack: TokenPack) {
    setBuyingPackId(pack.id);
    setError(null);
    setSuccess(null);
    try {
      const idempotencyKey = `tok_${pack.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const orderRes = await portalApiRequest<CreateOrderResponse>(
        '/farmer/tokens/purchases/order',
        {
          method: 'POST',
          accessToken,
          body: { tokenPackId: pack.id, idempotencyKey },
        }
      );

      let razorpayOrderId = orderRes.checkout.orderId;
      let razorpayPaymentId = `pay_sbx_${Date.now()}`;
      let razorpaySignature = 'sandbox_verified';

      if (orderRes.checkout.provider === 'RAZORPAY') {
        if (!orderRes.checkout.keyId) {
          throw new Error('Razorpay payment key is not configured on the server.');
        }
        const rzRes = await openRazorpayTokenCheckout({
          keyId: orderRes.checkout.keyId,
          orderId: orderRes.checkout.orderId,
          amountPaise: orderRes.checkout.amountPaise,
          currency: orderRes.checkout.currency,
          packName: pack.name,
          prefill: {
            name: actor?.fullName ?? undefined,
            email: actor?.email ?? undefined,
            contact: actor?.phone ?? undefined,
          },
        });
        razorpayOrderId = rzRes.razorpay_order_id;
        razorpayPaymentId = rzRes.razorpay_payment_id;
        razorpaySignature = rzRes.razorpay_signature;
      }

      await portalApiRequest('/farmer/tokens/purchases/verify', {
        method: 'POST',
        accessToken,
        body: {
          purchaseId: orderRes.purchase.id,
          razorpayOrderId,
          razorpayPaymentId,
          razorpaySignature,
        },
      });

      const credited = pack.tokenQuantity + pack.bonusTokens;
      setSelectedPack(null);
      setSuccess(
        `Added ${credited.toLocaleString('en-IN')} non-expiring tokens from ${pack.name} to your wallet!`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete token purchase');
    } finally {
      setBuyingPackId(null);
    }
  }

  return (
    <div className="space-y-6 pb-12">
      <ConsolePageHeader
        title="Token Wallet"
        subtitle="Prepaid, non-expiring tokens for optional farm promotions. Organic farm listings are always free."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/farmer/promotions"
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-50"
            >
              <MegaphoneIcon size={16} weight="duotone" />
              My Campaigns
            </Link>
            <Link
              href="/farmer/promotions/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1F4E3D] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#173B2E]"
            >
              <PlusCircleIcon size={16} weight="duotone" />
              Promote a Farm
            </Link>
          </div>
        }
      />

      {error ? <ConsoleAlert variant="error" description={error} /> : null}
      {success ? <ConsoleAlert variant="success" description={success} /> : null}

      {loading && !wallet ? (
        <ConsoleLoading label="Loading token wallet..." />
      ) : (
        <>
          {/* Wallet Metrics */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-emerald-800">
                <span>Available Tokens</span>
                <WalletIcon size={18} weight="duotone" />
              </div>
              <div className="mt-2 text-3xl font-bold text-emerald-950">
                {(wallet?.availableBalance ?? 0).toLocaleString('en-IN')}
              </div>
              <p className="mt-1 text-xs text-emerald-700">Never expires • ready for campaigns</p>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-amber-800">
                <span>Reserved Tokens</span>
                <CoinsIcon size={18} weight="duotone" />
              </div>
              <div className="mt-2 text-3xl font-bold text-amber-950">
                {(wallet?.reservedBalance ?? 0).toLocaleString('en-IN')}
              </div>
              <p className="mt-1 text-xs text-amber-700">
                {wallet?.activeCampaignsCount ?? 0} active/scheduled campaign
                {(wallet?.activeCampaignsCount ?? 0) === 1 ? '' : 's'}
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-neutral-500">
                <span>Lifetime Purchased</span>
                <CreditCardIcon size={18} weight="duotone" />
              </div>
              <div className="mt-2 text-3xl font-bold text-neutral-900">
                {(wallet?.lifetimePurchased ?? 0).toLocaleString('en-IN')}
              </div>
              <p className="mt-1 text-xs text-neutral-500">
                Bonus credited: {(wallet?.bonusBalance ?? 0).toLocaleString('en-IN')}
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-neutral-500">
                <span>Lifetime Spent</span>
                <SparkleIcon size={18} weight="duotone" />
              </div>
              <div className="mt-2 text-3xl font-bold text-neutral-900">
                {(wallet?.lifetimeSpent ?? 0).toLocaleString('en-IN')}
              </div>
              <p className="mt-1 text-xs text-neutral-500">Delivered promotion periods</p>
            </div>
          </div>

          {/* Buy Tokens Section */}
          <section className="rounded-xl border border-neutral-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-neutral-900">Buy Token Packages</h2>
                <p className="text-xs text-neutral-500">
                  One-time Razorpay payment. No subscriptions, no auto-renewals, and tokens never expire.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">
                <ShieldCheckIcon size={14} weight="duotone" />
                Server-Verified Razorpay Checkout
              </span>
            </div>

            {packs.length === 0 ? (
              <p className="mt-4 text-sm text-neutral-500">
                No active token packages are configured right now. Please check back soon.
              </p>
            ) : (
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                {packs.map((pack) => {
                  const totalTokens = pack.tokenQuantity + pack.bonusTokens;
                  const perToken = totalTokens > 0 ? pack.priceInPaise / 100 / totalTokens : 0;
                  return (
                    <div
                      key={pack.id}
                      className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-neutral-50/40 p-4 transition hover:border-[#1F4E3D]/50 hover:shadow-sm"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-base font-semibold text-neutral-900">{pack.name}</h3>
                          {pack.bonusTokens > 0 ? (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                              +{pack.bonusTokens} Bonus
                            </span>
                          ) : null}
                        </div>
                        {pack.description ? (
                          <p className="mt-1 text-xs text-neutral-600">{pack.description}</p>
                        ) : null}
                        <div className="mt-4 flex items-baseline gap-1.5">
                          <span className="text-2xl font-bold text-[#1F4E3D]">
                            {totalTokens.toLocaleString('en-IN')}
                          </span>
                          <span className="text-xs font-medium text-neutral-600">tokens</span>
                        </div>
                        {pack.bonusTokens > 0 ? (
                          <p className="mt-0.5 text-[11px] text-neutral-500">
                            {pack.tokenQuantity} base + {pack.bonusTokens} promotional bonus
                          </p>
                        ) : null}
                      </div>

                      <div className="mt-5 flex items-center justify-between border-t border-neutral-200 pt-3">
                        <div>
                          <div className="text-lg font-bold text-neutral-900">
                            {formatInr(pack.priceInPaise)}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            ~₹{perToken.toFixed(2)} / token
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={buyingPackId === pack.id}
                          onClick={() => setSelectedPack(pack)}
                          className="rounded-lg bg-[#1F4E3D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#173B2E] disabled:opacity-60"
                        >
                          {buyingPackId === pack.id ? 'Processing...' : 'Buy Now'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Ledger History */}
          <section className="rounded-xl border border-neutral-200 bg-white p-5">
            <h2 className="text-lg font-semibold text-neutral-900">Transaction Ledger</h2>
            <p className="text-xs text-neutral-500">
              Immutable record of every purchase credit, campaign reservation, daily settlement, and refund.
            </p>

            {transactions.length === 0 ? (
              <p className="mt-4 text-sm text-neutral-500">No wallet transactions yet.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-neutral-200 text-xs uppercase tracking-wide text-neutral-500">
                      <th className="py-2 pr-3 font-medium">Date</th>
                      <th className="py-2 pr-3 font-medium">Type</th>
                      <th className="py-2 pr-3 font-medium">Description</th>
                      <th className="py-2 pr-3 text-right font-medium">Tokens</th>
                      <th className="py-2 pr-3 text-right font-medium">Avail. After</th>
                      <th className="py-2 text-right font-medium">Reserved After</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {transactions.map((tx) => {
                      const isCredit = tx.direction === 'CREDIT';
                      return (
                        <tr key={tx.id} className="hover:bg-neutral-50/70">
                          <td className="whitespace-nowrap py-2.5 pr-3 text-xs text-neutral-600">
                            {new Date(tx.createdAt).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-3">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                                isCredit
                                  ? 'bg-emerald-50 text-emerald-800'
                                  : 'bg-neutral-100 text-neutral-700'
                              }`}
                            >
                              {isCredit ? (
                                <ArrowDownLeftIcon size={12} weight="bold" />
                              ) : (
                                <ArrowUpRightIcon size={12} weight="bold" />
                              )}
                              {formatLedgerLabel(tx.transactionType)}
                            </span>
                          </td>
                          <td className="max-w-xs py-2.5 pr-3 text-xs text-neutral-700">
                            {tx.description || tx.referenceType || '—'}
                          </td>
                          <td
                            className={`whitespace-nowrap py-2.5 pr-3 text-right font-semibold ${
                              isCredit ? 'text-emerald-700' : 'text-neutral-900'
                            }`}
                          >
                            {isCredit ? '+' : '-'}
                            {tx.amount.toLocaleString('en-IN')}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-3 text-right text-xs text-neutral-700">
                            {tx.availableBalanceAfter.toLocaleString('en-IN')}
                          </td>
                          <td className="whitespace-nowrap py-2.5 text-right text-xs text-neutral-500">
                            {tx.reservedBalanceAfter.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* Payment Summary Modal */}
      {selectedPack ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-neutral-900">Confirm Token Purchase</h3>
            <p className="mt-1 text-xs text-neutral-500">
              One-time payment via Razorpay. Purchased tokens never expire.
            </p>

            <div className="mt-4 space-y-2 rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-neutral-600">Package</span>
                <span className="font-semibold text-neutral-900">{selectedPack.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-600">Base Tokens</span>
                <span>{selectedPack.tokenQuantity.toLocaleString('en-IN')}</span>
              </div>
              {selectedPack.bonusTokens > 0 ? (
                <div className="flex justify-between text-emerald-700">
                  <span>Promotional Bonus</span>
                  <span>+{selectedPack.bonusTokens.toLocaleString('en-IN')}</span>
                </div>
              ) : null}
              <div className="flex justify-between border-t border-neutral-200 pt-2 text-base font-bold text-neutral-900">
                <span>Total Tokens</span>
                <span>
                  {(selectedPack.tokenQuantity + selectedPack.bonusTokens).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between text-base font-bold text-[#1F4E3D]">
                <span>Amount Payable</span>
                <span>{formatInr(selectedPack.priceInPaise)}</span>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(buyingPackId)}
                onClick={() => setSelectedPack(null)}
                className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(buyingPackId)}
                onClick={() => void handleConfirmPurchase(selectedPack)}
                className="rounded-lg bg-[#1F4E3D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#173B2E] disabled:opacity-60"
              >
                {buyingPackId ? 'Opening Checkout...' : `Pay ${formatInr(selectedPack.priceInPaise)}`}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function FarmerTokensPage() {
  return (
    <FarmerShell>
      {({ accessToken, actor }) =>
        accessToken ? <TokenWalletInner accessToken={accessToken} actor={actor} /> : null
      }
    </FarmerShell>
  );
}
