import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { AppButton, AppCard, AppHeader, AppInput, AppText, ErrorState } from '../../components/ui';
import {
  confirmEmailVerification,
  requestEmailVerification,
  resendEmailVerification,
} from '../../mobile-api';
import { colors, spacing } from '../../theme';

export interface EmailVerificationScreenProps {
  email: string;
  isSignedIn: boolean;
  onVerified: () => Promise<void>;
  onBack: () => void;
}

const RESEND_COOLDOWN_SECONDS = 60;

export function EmailVerificationScreen({
  email,
  isSignedIn,
  onVerified,
  onBack,
}: EmailVerificationScreenProps) {
  const [token, setToken] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function handleConfirm() {
    setError(null);
    setSuccessMsg(null);
    if (!token.trim()) {
      setError('Paste the verification token from your email.');
      return;
    }

    setLoading(true);
    try {
      await confirmEmailVerification(token.trim());
      setSuccessMsg('Email verified successfully.');
      await onVerified();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification token is invalid or expired.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (cooldown > 0) return;
    setError(null);
    setSuccessMsg(null);
    setResending(true);
    try {
      if (isSignedIn) {
        await resendEmailVerification();
      } else {
        await requestEmailVerification(email);
      }
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setSuccessMsg('If your email is eligible and delivery is configured, a verification link was sent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend verification email.');
    } finally {
      setResending(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'android' ? 'height' : undefined}
    >
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <AppHeader
          badge="Email Verification"
          title="Verify Your Email"
          subtitle={`Verification target: ${email}`}
          onBack={onBack}
          backLabel="Back"
        />

        <View style={styles.body}>
          {error ? <ErrorState title="Verification error" message={error} /> : null}

          {successMsg ? (
            <AppCard tone="tint" elevated={false}>
              <AppText variant="bodySmall" color="success">
                {successMsg}
              </AppText>
            </AppCard>
          ) : null}

          <AppCard>
            <AppText variant="bodySmall" color="textSecondary">
              Check your inbox for a single-use verification token sent to {email}, then paste it
              below to confirm your email address.
            </AppText>

            <AppInput
              label="Verification Token"
              value={token}
              onChangeText={setToken}
              autoCapitalize="none"
              placeholder="Paste verification token"
              editable={!loading}
            />

            <AppButton
              label="Confirm Email"
              onPress={() => void handleConfirm()}
              loading={loading}
              variant="primary"
            />

            <AppButton
              label={
                cooldown > 0
                  ? `Resend available in ${cooldown}s`
                  : 'Resend Verification Email'
              }
              onPress={() => void handleResend()}
              loading={resending}
              disabled={cooldown > 0}
              variant="outline"
            />
          </AppCard>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.warmAlabaster },
  content: { paddingBottom: spacing.xl },
  body: { padding: spacing.md, gap: spacing.md },
});
