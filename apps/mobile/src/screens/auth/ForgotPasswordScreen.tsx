import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { AppButton, AppCard, AppHeader, AppInput, AppText, ErrorState } from '../../components/ui';
import { requestPasswordReset } from '../../mobile-api';
import { colors, spacing } from '../../theme';

export interface ForgotPasswordScreenProps {
  onBackToLogin: () => void;
  onOpenResetWithToken: () => void;
}

export function ForgotPasswordScreen({
  onBackToLogin,
  onOpenResetWithToken,
}: ForgotPasswordScreenProps) {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit() {
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      await requestPasswordReset(email.trim());
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit reset request.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'android' ? 'height' : undefined}
    >
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <AppHeader
          badge="Account Recovery"
          title="Forgot Password"
          subtitle="Request a single-use password reset token."
          onBack={onBackToLogin}
          backLabel="Sign In"
        />

        <View style={styles.body}>
          {error ? <ErrorState title="Request failed" message={error} /> : null}

          {submitted ? (
            <AppCard tone="tint" elevated={false}>
              <AppText variant="h3" color="deepHarvestGreen">
                Check your email
              </AppText>
              <AppText variant="bodySmall" color="textPrimary">
                If an account matches that email address, password reset instructions have been
                sent.
              </AppText>
              <AppButton
                label="I Have a Reset Token"
                onPress={onOpenResetWithToken}
                variant="primary"
              />
            </AppCard>
          ) : (
            <AppCard>
              <AppInput
                label="Email"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="you@example.com"
                editable={!loading}
              />
              <AppButton
                label="Send Reset Instructions"
                onPress={() => void handleSubmit()}
                loading={loading}
                variant="primary"
              />
              <AppButton
                label="Already have a reset token?"
                onPress={onOpenResetWithToken}
                variant="outline"
              />
            </AppCard>
          )}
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
