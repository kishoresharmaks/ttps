'use client';

import { FarmEventDto, SupportedLocale } from '@ttps/shared';
import * as React from 'react';
import {
  CUSTOMER_AUTH_EVENT,
  CustomerAuthMeResponse,
  PublicDistrictItem,
  clearWebCustomerTokens,
  fetchCustomerMe,
  readWebCustomerTokens,
} from '../lib/public-api';
import { CustomerMarketplaceHub } from './CustomerMarketplaceHub';
import { LandingShowcase, ResolvedFeaturedFarm } from './LandingShowcase';
import { HomeEventsShowcase } from './PublicEventsShowcase';
import { WebFooter } from './WebFooter';

interface HomeExperienceSwitcherProps {
  locale: SupportedLocale;
  districts: PublicDistrictItem[];
  featuredFarms: ResolvedFeaturedFarm[];
  totalVerifiedFarms: number;
  events?: FarmEventDto[];
  selectedDistrictId?: string;
  selectedDistrictLabel?: string | null;
}

export function HomeExperienceSwitcher({
  locale,
  districts,
  featuredFarms,
  totalVerifiedFarms,
  events = [],
  selectedDistrictId,
  selectedDistrictLabel,
}: HomeExperienceSwitcherProps) {
  const [customerUser, setCustomerUser] = React.useState<CustomerAuthMeResponse | null>(null);

  React.useEffect(() => {
    let active = true;

    async function syncSession() {
      const tokens = readWebCustomerTokens();
      if (!tokens?.accessToken) {
        if (active) setCustomerUser(null);
        return;
      }
      const me = await fetchCustomerMe(tokens.accessToken);
      if (!active) return;
      if (!me) {
        clearWebCustomerTokens();
        setCustomerUser(null);
        return;
      }
      setCustomerUser(me);
    }

    void syncSession();
    const onChange = () => void syncSession();
    window.addEventListener(CUSTOMER_AUTH_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      active = false;
      window.removeEventListener(CUSTOMER_AUTH_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);

  if (customerUser) {
    return (
      <>
        <CustomerMarketplaceHub
          locale={locale}
          districts={districts}
          featuredFarms={featuredFarms}
          totalVerifiedFarms={totalVerifiedFarms}
          customerUser={customerUser}
          onSignedOut={() => setCustomerUser(null)}
        />
        <div className="bg-[#faf6ee]">
          <HomeEventsShowcase
            locale={locale}
            events={events}
            districtId={selectedDistrictId}
            districtLabel={selectedDistrictLabel}
          />
        </div>
      </>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F1E7] text-[#25342B]">
      <main className="flex-1">
        <LandingShowcase
          locale={locale}
          districts={districts}
          featuredFarms={featuredFarms}
          totalVerifiedFarms={totalVerifiedFarms}
        />
        <div className="bg-[#faf6ee]">
          <HomeEventsShowcase
            locale={locale}
            events={events}
            districtId={selectedDistrictId}
            districtLabel={selectedDistrictLabel}
          />
        </div>
      </main>
      <WebFooter locale={locale} />
    </div>
  );
}
