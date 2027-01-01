import { SupportedLocale } from '@ttps/shared';
import { useRef, useState } from 'react';
import {
  Animated,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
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

export interface RegisterScreenProps {
  locale: SupportedLocale;
  onRegister: (input: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
  }) => Promise<{ emailVerified: boolean; email: string | null }>;
  onNavigateLogin: () => void;
  onSuccessNeedsVerification: (email: string) => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function RegisterScreen({
  locale,
  onRegister,
  onNavigateLogin,
  onSuccessNeedsVerification,
}: RegisterScreenProps) {
  const insets = useSafeAreaInsets();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [error, setError] = useState<{
    field: 'fullName' | 'email' | 'phone' | 'password' | 'confirmPassword' | 'consent' | 'api';
    message: string;
  } | null>(null);
  const [status, setStatus] = useState<AuthSubmitStatus>('idle');

  const shakeX = useRef(new Animated.Value(0)).current;
  const emailValid = EMAIL_RE.test(email.trim());

  function refuse(
    field: 'fullName' | 'email' | 'phone' | 'password' | 'confirmPassword' | 'consent' | 'api',
    message: string,
  ) {
    setError({ field, message });
    triggerShake(shakeX);
  }

  async function handleSubmit() {
    if (fullName.trim().length < 2) {
      refuse('fullName', 'Enter your full name (at least 2 characters).');
      return;
    }
    if (!emailValid) {
      refuse('email', 'Enter a valid email address.');
      return;
    }
    if (phone.trim() && !/^\+[1-9]\d{7,14}$/.test(phone.trim())) {
      refuse('phone', 'Phone must be in E.164 format (e.g. +919876543210) or left blank.');
      return;
    }
    if (password.length < 8) {
      refuse('password', 'Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      refuse('confirmPassword', 'Passwords do not match.');
      return;
    }
    if (!consentAccepted) {
      refuse('consent', 'Please accept the Terms and Privacy Policy to continue.');
      return;
    }

    setError(null);
    setStatus('loading');
    try {
      const result = await onRegister({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        password,
      });
      setStatus('done');
      if (!result.emailVerified && result.email) {
        onSuccessNeedsVerification(result.email);
      }
    } catch (err) {
      setStatus('idle');
      refuse('api', err instanceof Error ? err.message : 'Registration failed');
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
          { paddingTop: Math.max(insets.top, spacing.md) + 12, paddingBottom: Math.max(insets.bottom, spacing.lg) + 16 },
        ]}
      >
        <Pressable
          onPress={onNavigateLogin}
          accessibilityRole="button"
          accessibilityLabel="Back to Sign In"
          style={styles.backRow}
        >
          <AppText variant="label" color="deepHarvestGreen">
            ← {locale === 'ta' ? 'உள்நுழைவு' : 'Sign In'}
          </AppText>
        </Pressable>

        <View style={styles.brandBadge}>
          <Image source={APP_LOGO_SOURCE} style={styles.brandLogoImg} resizeMode="contain" />
        </View>

        <View style={styles.heading}>
          <AppText variant="display" color="deepHarvestGreen">
            {locale === 'ta' ? 'கணக்கை உருவாக்க' : 'Create account'}
          </AppText>
          <AppText variant="body" color="textSecondary">
            {locale === 'ta'
              ? 'பண்ணை வருகைகள், முன்பதிவுகள் மற்றும் குழு திட்டங்களுக்குப் பதிவு செய்யவும்.'
              : 'Register once for farm discovery, bookings, QR passes, and group visits.'}
          </AppText>
        </View>

        <Animated.View style={[styles.form, { transform: [{ translateX: shakeX }] }]}>
          <FloatingField
            label={locale === 'ta' ? 'முழு பெயர்' : 'Full Name'}
            value={fullName}
            onChangeText={(v) => {
              setFullName(v);
              if (error) setError(null);
            }}
            valid={fullName.trim().length >= 2}
            error={error?.field === 'fullName' ? error.message : null}
            editable={status === 'idle'}
          />

          <FloatingField
            label={locale === 'ta' ? 'மின்னஞ்சல்' : 'Email'}
            value={email}
            onChangeText={(v) => {
              setEmail(v);
              if (error) setError(null);
            }}
            valid={emailValid}
            error={error?.field === 'email' ? error.message : null}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            editable={status === 'idle'}
          />

          <FloatingField
            label={locale === 'ta' ? 'தொலைபேசி (விருப்பம்)' : 'Phone (Optional)'}
            value={phone}
            onChangeText={(v) => {
              setPhone(v);
              if (error) setError(null);
            }}
            keyboardType="phone-pad"
            placeholder="+919876543210"
            helperText="International format (+91...) or leave blank."
            error={error?.field === 'phone' ? error.message : null}
            editable={status === 'idle'}
          />

          <FloatingField
            label={locale === 'ta' ? 'கடவுச்சொல்' : 'Password'}
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              if (error) setError(null);
            }}
            secureTextEntry={!showPassword}
            error={error?.field === 'password' ? error.message : null}
            editable={status === 'idle'}
            trailing={
              <Pressable
                onPress={() => setShowPassword((v) => !v)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                style={styles.toggleTouch}
              >
                <AppText variant="caption" color="deepHarvestGreen">
                  {showPassword ? 'Hide' : 'Show'}
                </AppText>
              </Pressable>
            }
          />

          <FloatingField
            label={locale === 'ta' ? 'கடவுச்சொல் உறுதிப்படுத்தல்' : 'Confirm Password'}
            value={confirmPassword}
            onChangeText={(v) => {
              setConfirmPassword(v);
              if (error) setError(null);
            }}
            valid={confirmPassword.length >= 8 && confirmPassword === password}
            secureTextEntry={!showPassword}
            error={error?.field === 'confirmPassword' ? error.message : null}
            editable={status === 'idle'}
          />

          <Pressable
            onPress={() => {
              setConsentAccepted((v) => !v);
              if (error?.field === 'consent') setError(null);
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: consentAccepted }}
            style={styles.consentRow}
          >
            <View style={[styles.checkbox, consentAccepted ? styles.checkboxChecked : undefined]}>
              {consentAccepted ? (
                <AppIcon name="check-circle" size={16} color={colors.warmAlabaster} strokeWidth={2.4} />
              ) : null}
            </View>
            <AppText variant="caption" color="textSecondary" style={styles.flexOne}>
              {locale === 'ta'
                ? 'விதிமுறைகள் மற்றும் தனியுரிமைக் கொள்கையை நான் ஏற்கிறேன்.'
                : 'I agree to the TTPS Terms of Service and Privacy Policy.'}
            </AppText>
          </Pressable>

          {error?.field === 'consent' || error?.field === 'api' ? (
            <AppText variant="caption" color="error" accessibilityRole="alert">
              {error.message}
            </AppText>
          ) : null}
        </Animated.View>

        <View style={styles.submitSlot}>
          <AuthSubmitButton
            status={status}
            label={locale === 'ta' ? 'கணக்கை உருவாக்க' : 'Create account'}
            doneLabel={locale === 'ta' ? 'உருவாக்கப்பட்டது' : 'Account created'}
            onPress={() => void handleSubmit()}
          />
        </View>

        <View style={styles.footer}>
          <AppText variant="bodySmall" color="textSecondary">
            {locale === 'ta' ? 'ஏற்கனவே கணக்கு உள்ளதா?' : 'Already have an account?'}
          </AppText>
          <Pressable
            onPress={onNavigateLogin}
            accessibilityRole="button"
            hitSlop={8}
            style={styles.footerLinkTouch}
          >
            <AppText variant="label" color="deepHarvestGreen">
              {locale === 'ta' ? 'உள்நுழைக' : 'Sign in'}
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
  backRow: {
    alignSelf: 'flex-start',
    minHeight: sizes.minTouchTarget,
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  brandBadge: {
    width: 64,
    height: 64,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLogoImg: {
    width: 64,
    height: 64,
  },
  heading: {
    marginTop: spacing.md,
    gap: 6,
  },
  form: {
    marginTop: spacing.lg,
    gap: spacing.sm,
  },
  toggleTouch: {
    minHeight: sizes.minTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: sizes.minTouchTarget,
    marginTop: 2,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: colors.deepHarvestGreen,
    borderColor: colors.deepHarvestGreen,
  },
  flexOne: {
    flex: 1,
  },
  submitSlot: {
    marginTop: spacing.lg,
  },
  footer: {
    marginTop: spacing.lg,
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
