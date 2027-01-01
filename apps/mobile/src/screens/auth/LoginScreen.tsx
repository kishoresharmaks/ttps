import { SupportedLocale } from '@ttps/shared';
import { useRef, useState, type ComponentRef } from 'react';
import {
  Animated,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon, AppText } from '../../components/ui';
import { APP_LOGO_SOURCE } from '../../lib/brand-assets';
import { colors, radius, sizes, spacing } from '../../theme';
import {
  AuthBlooms,
  AuthSubmitButton,
  FloatingField,
  triggerShake,
  type AuthSubmitStatus,
} from './AuthMotionPrimitives';

export interface LoginScreenProps {
  locale: SupportedLocale;
  onLogin: (identifier: string, password: string) => Promise<void>;
  onNavigateRegister: () => void;
  onNavigateForgotPassword: () => void;
  destinationHint?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function LoginScreen({
  locale,
  onLogin,
  onNavigateRegister,
  onNavigateForgotPassword,
  destinationHint,
}: LoginScreenProps) {
  const insets = useSafeAreaInsets();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<{ field: 'identifier' | 'password'; message: string } | null>(
    null,
  );
  const [status, setStatus] = useState<AuthSubmitStatus>('idle');

  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const shakeX = useRef(new Animated.Value(0)).current;
  const isValidEmail = EMAIL_RE.test(identifier.trim());

  function refuse(next: { field: 'identifier' | 'password'; message: string }) {
    setError(next);
    triggerShake(shakeX);
  }

  async function handleSubmit() {
    if (!identifier.trim()) {
      refuse({
        field: 'identifier',
        message:
          locale === 'ta'
            ? 'மின்னஞ்சல் அல்லது தொலைபேசி எண்ணை உள்ளிடவும்.'
            : 'Enter your email or phone number.',
      });
      return;
    }
    if (!password) {
      refuse({
        field: 'password',
        message: locale === 'ta' ? 'கடவுச்சொல்லை உள்ளிடவும்.' : 'Enter your password.',
      });
      return;
    }

    setError(null);
    setStatus('loading');
    try {
      await onLogin(identifier.trim(), password);
      setStatus('done');
    } catch (err) {
      setStatus('idle');
      const message = err instanceof Error ? err.message : 'Sign in failed';
      refuse({
        field: /email|phone|user|account/i.test(message) ? 'identifier' : 'password',
        message,
      });
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'android' ? 'height' : undefined}
    >
      <AuthBlooms />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, spacing.md) + 28, paddingBottom: Math.max(insets.bottom, spacing.lg) + 12 },
        ]}
      >
        <View style={styles.brandBadge}>
          <Image source={APP_LOGO_SOURCE} style={styles.brandLogoImg} resizeMode="contain" />
        </View>

        <View style={styles.heading}>
          <AppText variant="display" color="deepHarvestGreen">
            {locale === 'ta' ? 'மீண்டும் வருக' : 'Welcome back'}
          </AppText>
          <AppText variant="body" color="textSecondary" style={styles.subtitle}>
            {destinationHint
              ? `Sign in to continue to ${destinationHint}.`
              : locale === 'ta'
                ? 'உங்கள் பண்ணை முன்பதிவுகள் மற்றும் QR சீட்டுகளைக் காண உள்நுழையவும்.'
                : 'Sign in to access your farm bookings, QR passes, and group visits.'}
          </AppText>
        </View>

        <Animated.View style={[styles.form, { transform: [{ translateX: shakeX }] }]}>
          <FloatingField
            label={locale === 'ta' ? 'மின்னஞ்சல் அல்லது தொலைபேசி' : 'Email or Phone'}
            value={identifier}
            onChangeText={(v) => {
              setIdentifier(v);
              if (error) setError(null);
            }}
            valid={isValidEmail}
            error={error?.field === 'identifier' ? error.message : null}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            returnKeyType="next"
            editable={status === 'idle'}
            onSubmitEditing={() => passwordRef.current?.focus()}
          />

          <FloatingField
            inputRef={passwordRef}
            label={locale === 'ta' ? 'கடவுச்சொல்' : 'Password'}
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              if (error) setError(null);
            }}
            error={error?.field === 'password' ? error.message : null}
            secureTextEntry={!showPassword}
            autoComplete="password"
            returnKeyType="go"
            editable={status === 'idle'}
            onSubmitEditing={() => void handleSubmit()}
            trailing={
              <Pressable
                onPress={() => setShowPassword((v) => !v)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                style={styles.toggleTouch}
              >
                <AppText variant="caption" color="deepHarvestGreen">
                  {showPassword
                    ? locale === 'ta'
                      ? 'மறை'
                      : 'Hide'
                    : locale === 'ta'
                      ? 'காட்டு'
                      : 'Show'}
                </AppText>
              </Pressable>
            }
          />

          <Pressable
            onPress={onNavigateForgotPassword}
            accessibilityRole="button"
            hitSlop={8}
            style={styles.forgot}
          >
            <AppText variant="label" color="terracottaAccent">
              {locale === 'ta' ? 'கடவுச்சொல்லை மறந்துவிட்டீர்களா?' : 'Forgot password?'}
            </AppText>
          </Pressable>
        </Animated.View>

        <View style={styles.submitSlot}>
          <AuthSubmitButton
            status={status}
            label={locale === 'ta' ? 'உள்நுழைக' : 'Sign in'}
            doneLabel={locale === 'ta' ? 'உள்நுழைந்தது' : 'Signed in'}
            onPress={() => void handleSubmit()}
          />
        </View>

        <View style={styles.spacer} />

        <View style={styles.footer}>
          <AppText variant="bodySmall" color="textSecondary">
            {locale === 'ta' ? 'புதியவரா?' : 'New to TTPS?'}
          </AppText>
          <Pressable
            onPress={onNavigateRegister}
            accessibilityRole="button"
            hitSlop={8}
            style={styles.footerLinkTouch}
          >
            <AppText variant="label" color="deepHarvestGreen">
              {locale === 'ta' ? 'கணக்கை உருவாக்கவும்' : 'Create an account'}
            </AppText>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.warmAlabaster,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
  },
  brandBadge: {
    width: 68,
    height: 68,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLogoImg: {
    width: 68,
    height: 68,
  },
  heading: {
    marginTop: spacing.xl,
    gap: spacing.xs,
  },
  subtitle: {
    lineHeight: 22,
  },
  form: {
    marginTop: spacing.xl,
    gap: spacing.sm,
  },
  toggleTouch: {
    minHeight: sizes.minTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  forgot: {
    alignSelf: 'flex-end',
    minHeight: 36,
    justifyContent: 'center',
  },
  submitSlot: {
    marginTop: spacing.lg,
  },
  spacer: {
    flex: 1,
    minHeight: spacing.xl,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  footerLinkTouch: {
    minHeight: sizes.minTouchTarget,
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
});
