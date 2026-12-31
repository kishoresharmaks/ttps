import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppButton, AppCard, AppHeader, AppInput, AppText, ErrorState } from '../../components/ui';
import { confirmPasswordReset } from '../../mobile-api';
import { colors, sizes, spacing } from '../../theme';

export interface ResetPasswordScreenProps {
  onBackToLogin: () => void;
}

export function ResetPasswordScreen({ onBackToLogin }: ResetPasswordScreenProps) {
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  async function handleSubmit() {
    setError(null);
    if (!token.trim()) {
      setError('Enter the reset token from your email.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      await confirmPasswordReset(token.trim(), newPassword);
      setCompleted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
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
          title="Reset Password"
          subtitle="Set a new password using your single-use token."
          onBack={onBackToLogin}
          backLabel="Sign In"
        />

        <View style={styles.body}>
          {error ? <ErrorState title="Reset failed" message={error} /> : null}

          {completed ? (
            <AppCard tone="tint" elevated={false}>
              <AppText variant="h3" color="deepHarvestGreen">
                Password updated
              </AppText>
              <AppText variant="bodySmall" color="textPrimary">
                Your password has been reset and existing sessions were revoked. Sign in with your
                new password.
              </AppText>
              <AppButton label="Back to Sign In" onPress={onBackToLogin} variant="primary" />
            </AppCard>
          ) : (
            <AppCard>
              <AppInput
                label="Reset Token"
                value={token}
                onChangeText={setToken}
                autoCapitalize="none"
                placeholder="Paste reset token"
                editable={!loading}
              />
              <AppInput
                label="New Password"
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry={!showPassword}
                placeholder="At least 8 characters"
                editable={!loading}
              />
              <AppInput
                label="Confirm New Password"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={!showPassword}
                placeholder="Re-enter new password"
                editable={!loading}
              />

              <Pressable
                onPress={() => setShowPassword((v) => !v)}
                accessibilityRole="button"
                style={styles.linkTouch}
              >
                <AppText variant="label" color="deepHarvestGreen">
                  {showPassword ? 'Hide passwords' : 'Show passwords'}
                </AppText>
              </Pressable>

              <AppButton
                label="Reset Password"
                onPress={() => void handleSubmit()}
                loading={loading}
                variant="primary"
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
  linkTouch: { minHeight: sizes.minTouchTarget, justifyContent: 'center', alignSelf: 'flex-start' },
});
