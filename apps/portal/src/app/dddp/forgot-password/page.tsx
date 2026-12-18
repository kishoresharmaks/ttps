'use client';

import { DddpShell } from '../../../components/DddpShell';
import { PortalForgotPasswordCard } from '../../../components/PortalForgotPasswordCard';

export default function DddpForgotPasswordPage() {
  return (
    <DddpShell>
      {({ locale }) => <PortalForgotPasswordCard locale={locale} loginHref="/dddp/login" />}
    </DddpShell>
  );
}
