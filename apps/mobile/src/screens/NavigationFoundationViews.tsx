import { SUPPORTED_LOCALES, SupportedLocale, getTranslations } from '@ttps/shared';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { AppIcon, AppText, type AppIconName } from '../components/ui';
import {
  MobileCustomerProfile,
  deleteMobileAccount,
  getMobileWebBaseUrl,
} from '../mobile-api';
import { colors, radius, sizes } from '../theme';
import { EmailVerificationScreen } from './auth/EmailVerificationScreen';

const BAR_HEIGHT = 44;

function IconTile({ name, bg, color }: { name: AppIconName; bg: string; color: string }) {
  return (
    <View style={[styles.iconTile, { backgroundColor: bg }]}>
      <AppIcon name={name} size={17} color={color} strokeWidth={2.2} />
    </View>
  );
}

export function ProfileFoundationScreen({
  locale,
  onChangeLocale,
  profile,
  emailFallback,
  onRefreshProfile,
  onLogout,
  onOpenBookings,
  onOpenGroupsRewards,
}: {
  locale: SupportedLocale;
  onChangeLocale: (next: SupportedLocale) => void;
  profile: MobileCustomerProfile | null;
  emailFallback: string | null;
  onRefreshProfile: () => Promise<void>;
  onLogout: () => Promise<void>;
  onOpenBookings: () => void;
  onOpenGroupsRewards?: () => void;
}) {
  const t = getTranslations(locale);
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const openLegalUrl = (path: string) => {
    const url = `${getMobileWebBaseUrl()}/${locale}${path}`;
    void Linking.openURL(url).catch(() => {
      Alert.alert('Unable to open link', url);
    });
  };

  const handleConfirmDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      setDeleteError('Type DELETE to permanently remove your account.');
      return;
    }
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteMobileAccount({
        confirmText: 'DELETE',
        ...(deletePassword.trim() ? { password: deletePassword } : {}),
      });
      setDeleteModalOpen(false);
      await onLogout();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete account right now.');
    } finally {
      setDeleting(false);
    }
  };

  const scrollY = useRef(new Animated.Value(0)).current;
  const thumbIndex = SUPPORTED_LOCALES.indexOf(locale);
  const thumbAnim = useRef(new Animated.Value(Math.max(0, thumbIndex))).current;

  useEffect(() => {
    Animated.spring(thumbAnim, {
      toValue: Math.max(0, thumbIndex),
      damping: 20,
      stiffness: 240,
      mass: 0.7,
      useNativeDriver: false,
    }).start();
  }, [thumbIndex, thumbAnim]);

  const displayEmail = profile?.email ?? emailFallback;
  const displayName = profile?.fullName || 'Customer Profile';
  const initials =
    displayName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || 'T';

  if (verifyingEmail && displayEmail) {
    return (
      <EmailVerificationScreen
        email={displayEmail}
        isSignedIn
        onVerified={async () => {
          await onRefreshProfile();
          setVerifyingEmail(false);
        }}
        onBack={() => setVerifyingEmail(false)}
      />
    );
  }

  const largeTitleOpacity = scrollY.interpolate({
    inputRange: [0, 34],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });
  const barOpacity = scrollY.interpolate({
    inputRange: [18, 44],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const thumbLeft = thumbAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '50%'],
  });

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await onRefreshProfile();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'android' ? 'height' : undefined}
    >
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
        })}
        contentContainerStyle={styles.content}
      >
        <Animated.View style={{ opacity: largeTitleOpacity }}>
          <AppText variant="display" color="deepHarvestGreen" style={styles.largeTitle}>
            {locale === 'ta' ? 'சுயவிவரம்' : 'Profile'}
          </AppText>
        </Animated.View>

        {/* Profile Card */}
        <Pressable
          onPress={() => void handleRefresh()}
          accessibilityRole="button"
          accessibilityLabel={`${displayName}. Tap to refresh profile.`}
          android_ripple={{ color: colors.surfaceTint }}
          style={styles.profileCard}
        >
          <View style={styles.avatar}>
            <AppText variant="h2" color="textOnPrimary">
              {initials}
            </AppText>
          </View>
          <View style={styles.profileBody}>
            <View style={styles.nameRow}>
              <AppText variant="h3" color="textPrimary" numberOfLines={1} style={styles.flexShrink}>
                {displayName}
              </AppText>
              <View style={styles.badgePill}>
                <AppText variant="caption" color="deepHarvestGreen">
                  {profile?.emailVerified ? 'VERIFIED' : 'MEMBER'}
                </AppText>
              </View>
            </View>
            {displayEmail ? (
              <AppText variant="bodySmall" color="textSecondary" numberOfLines={1}>
                {displayEmail}
              </AppText>
            ) : null}
          </View>
          {refreshing ? (
            <ActivityIndicator size="small" color={colors.deepHarvestGreen} />
          ) : (
            <AppIcon name="chevron-right" size={18} color={colors.textMuted} strokeWidth={2.2} />
          )}
        </Pressable>

        {/* Account Section */}
        <View style={styles.section}>
          <AppText variant="caption" color="textMuted" style={styles.sectionLabel}>
            {locale === 'ta' ? 'கணக்கு' : 'ACCOUNT'}
          </AppText>
          <View style={styles.groupCard}>
            <Pressable
              disabled={!displayEmail || !profile || profile.emailVerified}
              onPress={() => setVerifyingEmail(true)}
              accessibilityRole="button"
              style={styles.row}
            >
              <IconTile
                name="shield-check"
                bg={profile?.emailVerified ? colors.successSurface : colors.warmTerracottaTint}
                color={profile?.emailVerified ? colors.success : colors.terracottaAccent}
              />
              <View style={styles.flexOne}>
                <AppText variant="label" color="textPrimary">
                  Email Verification
                </AppText>
                <AppText variant="caption" color="textSecondary" numberOfLines={1}>
                  {displayEmail ?? 'No email linked'}
                </AppText>
              </View>
              <AppText
                variant="caption"
                color={profile?.emailVerified ? 'success' : 'terracottaAccent'}
              >
                {profile?.emailVerified ? 'Verified' : 'Verify →'}
              </AppText>
            </Pressable>

            {profile?.phone ? (
              <>
                <View style={styles.divider} />
                <View style={styles.row}>
                  <IconTile name="user" bg={colors.softSage} color={colors.deepHarvestGreen} />
                  <View style={styles.flexOne}>
                    <AppText variant="label" color="textPrimary">
                      Phone
                    </AppText>
                    <AppText variant="caption" color="textSecondary">
                      {profile.phone}
                    </AppText>
                  </View>
                  <AppText
                    variant="caption"
                    color={profile.phoneVerified ? 'success' : 'textMuted'}
                  >
                    {profile.phoneVerified ? 'Verified' : 'Unverified'}
                  </AppText>
                </View>
              </>
            ) : null}
          </View>
        </View>

        {/* Activity Section */}
        <View style={styles.section}>
          <AppText variant="caption" color="textMuted" style={styles.sectionLabel}>
            {locale === 'ta' ? 'செயல்பாடுகள்' : 'VISITS & REWARDS'}
          </AppText>
          <View style={styles.groupCard}>
            <Pressable
              onPress={onOpenBookings}
              accessibilityRole="button"
              android_ripple={{ color: colors.surfaceTint }}
              style={styles.row}
            >
              <IconTile name="ticket" bg={colors.softSage} color={colors.deepHarvestGreen} />
              <AppText variant="label" color="textPrimary" style={styles.flexOne}>
                My Bookings & QR Passes
              </AppText>
              <AppIcon name="chevron-right" size={18} color={colors.textMuted} strokeWidth={2.2} />
            </Pressable>

            {onOpenGroupsRewards ? (
              <>
                <View style={styles.divider} />
                <Pressable
                  onPress={onOpenGroupsRewards}
                  accessibilityRole="button"
                  android_ripple={{ color: colors.surfaceTint }}
                  style={styles.row}
                >
                  <IconTile
                    name="users"
                    bg={colors.warmTerracottaTint}
                    color={colors.terracottaAccent}
                  />
                  <AppText variant="label" color="textPrimary" style={styles.flexOne}>
                    Group Programs & Visit Points
                  </AppText>
                  <AppIcon
                    name="chevron-right"
                    size={18}
                    color={colors.textMuted}
                    strokeWidth={2.2}
                  />
                </Pressable>
              </>
            ) : null}
          </View>
        </View>

        {/* Preferences Section */}
        <View style={styles.section}>
          <AppText variant="caption" color="textMuted" style={styles.sectionLabel}>
            {locale === 'ta' ? 'விருப்பங்கள்' : 'PREFERENCES'}
          </AppText>
          <View style={styles.groupCard}>
            <View style={styles.appearanceBlock}>
              <View style={styles.appearanceHead}>
                <IconTile name="compass" bg={colors.softSage} color={colors.deepHarvestGreen} />
                <AppText variant="label" color="textPrimary" style={styles.flexOne}>
                  {t.common.languageLabel}
                </AppText>
                <AppText variant="caption" color="textSecondary">
                  {t.common.languages[locale]}
                </AppText>
              </View>

              <View style={styles.segTrack}>
                <Animated.View style={[styles.segThumb, { left: thumbLeft }]} />
                {SUPPORTED_LOCALES.map((loc) => {
                  const active = loc === locale;
                  return (
                    <Pressable
                      key={loc}
                      onPress={() => onChangeLocale(loc)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      style={styles.segOption}
                    >
                      <AppText
                        variant="label"
                        color={active ? 'deepHarvestGreen' : 'textSecondary'}
                      >
                        {t.common.languages[loc]}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        </View>

        {/* Legal & Privacy Section */}
        <View style={styles.section}>
          <AppText variant="caption" color="textMuted" style={styles.sectionLabel}>
            {locale === 'ta' ? 'சட்டம் & தனியுரிமை' : 'LEGAL & PRIVACY'}
          </AppText>
          <View style={styles.groupCard}>
            <Pressable
              onPress={() => openLegalUrl('/privacy')}
              accessibilityRole="link"
              android_ripple={{ color: colors.surfaceTint }}
              style={styles.row}
            >
              <IconTile name="shield-check" bg={colors.softSage} color={colors.deepHarvestGreen} />
              <AppText variant="label" color="textPrimary" style={styles.flexOne}>
                {t.web.privacyTitle}
              </AppText>
              <AppIcon name="chevron-right" size={18} color={colors.textMuted} strokeWidth={2.2} />
            </Pressable>
            <View style={styles.divider} />
            <Pressable
              onPress={() => openLegalUrl('/terms')}
              accessibilityRole="link"
              android_ripple={{ color: colors.surfaceTint }}
              style={styles.row}
            >
              <IconTile name="check-circle" bg={colors.softSage} color={colors.deepHarvestGreen} />
              <AppText variant="label" color="textPrimary" style={styles.flexOne}>
                {locale === 'ta' ? 'சேவை விதிமுறைகள்' : 'Terms of Service'}
              </AppText>
              <AppIcon name="chevron-right" size={18} color={colors.textMuted} strokeWidth={2.2} />
            </Pressable>
            <View style={styles.divider} />
            <Pressable
              onPress={() => openLegalUrl('/licenses')}
              accessibilityRole="link"
              android_ripple={{ color: colors.surfaceTint }}
              style={styles.row}
            >
              <IconTile name="compass" bg={colors.softSage} color={colors.deepHarvestGreen} />
              <AppText variant="label" color="textPrimary" style={styles.flexOne}>
                Open-Source Licenses
              </AppText>
              <AppIcon name="chevron-right" size={18} color={colors.textMuted} strokeWidth={2.2} />
            </Pressable>
            <View style={styles.divider} />
            <Pressable
              onPress={() => openLegalUrl('/help')}
              accessibilityRole="link"
              android_ripple={{ color: colors.surfaceTint }}
              style={styles.row}
            >
              <IconTile name="bell" bg={colors.warmTerracottaTint} color={colors.terracottaAccent} />
              <AppText variant="label" color="textPrimary" style={styles.flexOne}>
                Help &amp; Support
              </AppText>
              <AppIcon name="chevron-right" size={18} color={colors.textMuted} strokeWidth={2.2} />
            </Pressable>
            <View style={styles.divider} />
            <Pressable
              onPress={() => {
                setDeleteError(null);
                setDeletePassword('');
                setDeleteConfirmText('');
                setDeleteModalOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Delete account"
              android_ripple={{ color: colors.errorSurface }}
              style={styles.row}
            >
              <IconTile name="x" bg={colors.errorSurface} color={colors.error} />
              <AppText variant="label" color="error" style={styles.flexOne}>
                Delete Account
              </AppText>
              <AppIcon name="chevron-right" size={18} color={colors.error} strokeWidth={2.2} />
            </Pressable>
          </View>
        </View>

        {/* Sign Out */}
        <View style={styles.section}>
          <View style={styles.groupCard}>
            <Pressable
              disabled={signingOut}
              onPress={() => {
                setSigningOut(true);
                void onLogout().finally(() => setSigningOut(false));
              }}
              accessibilityRole="button"
              accessibilityLabel="Sign out"
              android_ripple={{ color: colors.errorSurface }}
              style={styles.row}
            >
              <IconTile name="arrow-right" bg={colors.errorSurface} color={colors.error} />
              <AppText variant="label" color="error" style={styles.flexOne}>
                {signingOut ? 'Signing out...' : 'Sign out'}
              </AppText>
              {signingOut ? <ActivityIndicator size="small" color={colors.error} /> : null}
            </Pressable>
          </View>
        </View>

        <AppText variant="caption" color="textMuted" style={styles.version}>
          TTPS Mobile v1.0.0 · Tamil Nadu Farm Visits
        </AppText>
      </Animated.ScrollView>

      <Modal
        visible={deleteModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) setDeleteModalOpen(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <AppText variant="h3" color="error">
              Delete Account
            </AppText>
            <AppText variant="caption" color="textSecondary">
              This permanently anonymizes your profile, email, phone, and signs out all devices.
              Type DELETE to confirm.
            </AppText>
            <TextInput
              value={deletePassword}
              onChangeText={setDeletePassword}
              secureTextEntry
              placeholder="Current password (if set)"
              placeholderTextColor={colors.textMuted}
              style={styles.modalInput}
            />
            <TextInput
              value={deleteConfirmText}
              onChangeText={setDeleteConfirmText}
              autoCapitalize="characters"
              placeholder="Type DELETE"
              placeholderTextColor={colors.textMuted}
              style={styles.modalInput}
            />
            {deleteError ? (
              <AppText variant="caption" color="error">
                {deleteError}
              </AppText>
            ) : null}
            <View style={styles.modalActions}>
              <Pressable
                disabled={deleting}
                onPress={() => setDeleteModalOpen(false)}
                style={styles.modalCancelBtn}
              >
                <AppText variant="label" color="textSecondary">
                  Cancel
                </AppText>
              </Pressable>
              <Pressable
                disabled={deleting}
                onPress={() => void handleConfirmDeleteAccount()}
                style={styles.modalDeleteBtn}
              >
                {deleting ? (
                  <ActivityIndicator size="small" color={colors.surface} />
                ) : (
                  <AppText variant="label" color="surface">
                    Delete
                  </AppText>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Collapsing Header Bar */}
      <Animated.View pointerEvents="none" style={[styles.stickyBar, { opacity: barOpacity }]}>
        <AppText variant="h3" color="deepHarvestGreen">
          {locale === 'ta' ? 'சுயவிவரம்' : 'Profile'}
        </AppText>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.warmAlabaster },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32 },
  largeTitle: { marginLeft: 4, marginBottom: 14 },
  stickyBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: BAR_HEIGHT,
    backgroundColor: colors.warmAlabaster,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.deepHarvestGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileBody: { flex: 1, gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.softSage,
  },
  section: { marginTop: 22 },
  sectionLabel: { marginLeft: 14, marginBottom: 8, letterSpacing: 0.6 },
  groupCard: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  row: {
    minHeight: Math.max(54, sizes.minTouchTarget),
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  iconTile: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginLeft: 60,
  },
  appearanceBlock: { padding: 14, gap: 12 },
  appearanceHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  segTrack: {
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.sandSurface,
    padding: 3,
    flexDirection: 'row',
    position: 'relative',
  },
  segThumb: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    width: '50%',
    borderRadius: 9,
    backgroundColor: colors.surface,
    marginLeft: 3,
  },
  segOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  flexOne: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  version: { textAlign: 'center', marginTop: 24 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  modalCard: {
    borderRadius: 20,
    backgroundColor: colors.surface,
    padding: 20,
    gap: 12,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.textPrimary,
    backgroundColor: colors.warmAlabaster,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.sandSurface,
  },
  modalDeleteBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.error,
    minWidth: 80,
    alignItems: 'center',
  },
});
