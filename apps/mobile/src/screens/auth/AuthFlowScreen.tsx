import { SupportedLocale } from '@ttps/shared';
import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { EmailVerificationScreen } from './EmailVerificationScreen';
import { ForgotPasswordScreen } from './ForgotPasswordScreen';
import { LoginScreen } from './LoginScreen';
import { RegisterScreen } from './RegisterScreen';
import { ResetPasswordScreen } from './ResetPasswordScreen';

type AuthStep = 'login' | 'register' | 'verify-email' | 'forgot-password' | 'reset-password';

export function AuthFlowScreen({
  locale,
  destinationHint,
}: {
  locale: SupportedLocale;
  destinationHint?: string;
}) {
  const { login, register, refreshProfile, isAuthenticated, pendingVerificationEmail } = useAuth();
  const [step, setStep] = useState<AuthStep>('login');
  const [verifyEmail, setVerifyEmail] = useState(pendingVerificationEmail ?? '');

  if (step === 'register') {
    return (
      <RegisterScreen
        locale={locale}
        onRegister={register}
        onNavigateLogin={() => setStep('login')}
        onSuccessNeedsVerification={(email) => {
          setVerifyEmail(email);
          setStep('verify-email');
        }}
      />
    );
  }

  if (step === 'verify-email') {
    return (
      <EmailVerificationScreen
        email={verifyEmail || pendingVerificationEmail || ''}
        isSignedIn={isAuthenticated}
        onVerified={refreshProfile}
        onBack={() => setStep('login')}
      />
    );
  }

  if (step === 'forgot-password') {
    return (
      <ForgotPasswordScreen
        onBackToLogin={() => setStep('login')}
        onOpenResetWithToken={() => setStep('reset-password')}
      />
    );
  }

  if (step === 'reset-password') {
    return <ResetPasswordScreen onBackToLogin={() => setStep('login')} />;
  }

  return (
    <LoginScreen
      locale={locale}
      onLogin={login}
      onNavigateRegister={() => setStep('register')}
      onNavigateForgotPassword={() => setStep('forgot-password')}
      destinationHint={destinationHint}
    />
  );
}
