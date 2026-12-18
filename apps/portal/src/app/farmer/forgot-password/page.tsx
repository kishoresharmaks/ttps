'use client';

import { FarmerShell } from '../../../components/FarmerShell';
import { PortalForgotPasswordCard } from '../../../components/PortalForgotPasswordCard';

export default function FarmerForgotPasswordPage() {
  return (
    <FarmerShell>
      {({ locale }) => <PortalForgotPasswordCard locale={locale} loginHref="/farmer/login" />}
    </FarmerShell>
  );
}
