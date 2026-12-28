import { SupportedLocale, pickBilingualText } from '@ttps/shared';
import { useEffect, useMemo, useRef } from 'react';
import { Animated, Modal, PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MobileDistrictItem } from '../../mobile-api';
import { colors, radius, sizes, spacing } from '../../theme';
import { AppIcon, AppText } from '../ui';

const SHEET_HIDDEN_Y = 460;

// Apple rubber-band resistance curve for overscroll past top boundary
function rubberband(overshoot: number, dimension = 180, constant = 0.55): number {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

// Apple exponential-decay momentum projection
function project(initialVelocityPxPerSec: number, decelerationRate = 0.992): number {
  return ((initialVelocityPxPerSec / 1000) * decelerationRate) / (1 - decelerationRate);
}

export interface DistrictPickerSheetProps {
  open: boolean;
  locale: SupportedLocale;
  districts: MobileDistrictItem[];
  selectedDistrictId: string;
  onSelect: (districtId: string) => void;
  onClose: () => void;
}

export function DistrictPickerSheet({
  open,
  locale,
  districts,
  selectedDistrictId,
  onSelect,
  onClose,
}: DistrictPickerSheetProps) {
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(open ? 0 : SHEET_HIDDEN_Y)).current;

  useEffect(() => {
    Animated.spring(translateY, {
      toValue: open ? 0 : SHEET_HIDDEN_Y,
      damping: 26,
      stiffness: 280,
      mass: 0.9,
      useNativeDriver: true,
    }).start();
  }, [open, translateY]);

  const scrimOpacity = translateY.interpolate({
    inputRange: [0, SHEET_HIDDEN_Y],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_evt, gesture) => Math.abs(gesture.dy) > 6,
        onPanResponderMove: (_evt, gesture) => {
          const nextY = gesture.dy >= 0 ? gesture.dy : rubberband(gesture.dy);
          translateY.setValue(nextY);
        },
        onPanResponderRelease: (_evt, gesture) => {
          const velocityPxPerSec = gesture.vy * 1000;
          const projectedY = gesture.dy + project(velocityPxPerSec);
          if (projectedY > 130 || gesture.vy > 0.75) {
            Animated.spring(translateY, {
              toValue: SHEET_HIDDEN_Y,
              velocity: gesture.vy,
              damping: 26,
              stiffness: 280,
              mass: 0.9,
              useNativeDriver: true,
            }).start(({ finished }) => {
              if (finished) onClose();
            });
          } else {
            Animated.spring(translateY, {
              toValue: 0,
              velocity: gesture.vy,
              damping: 26,
              stiffness: 280,
              mass: 0.9,
              useNativeDriver: true,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateY, {
            toValue: 0,
            damping: 26,
            stiffness: 280,
            mass: 0.9,
            useNativeDriver: true,
          }).start();
        },
      }),
    [onClose, translateY],
  );

  return (
    <Modal
      visible={open}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[StyleSheet.absoluteFill, styles.layer]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: scrimOpacity }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close district picker"
            onPress={onClose}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            {
              paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.sm,
              transform: [{ translateY }],
            },
          ]}
        >
        <View {...panResponder.panHandlers} style={styles.dragHandleArea}>
          <View style={styles.grabber} />
          <View style={styles.headerRow}>
            <AppText variant="h2" color="deepHarvestGreen">
              {locale === 'ta' ? 'மாவட்டத்தைத் தேர்ந்தெடுக்கவும்' : 'Choose District'}
            </AppText>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={styles.closeBtn}
            >
              <AppIcon name="x" size={18} color={colors.textPrimary} strokeWidth={2.2} />
            </Pressable>
          </View>
        </View>

        <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
          <Pressable
            onPress={() => {
              onSelect('');
              onClose();
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: !selectedDistrictId }}
            style={[styles.option, !selectedDistrictId ? styles.optionActive : undefined]}
          >
            <View style={[styles.iconCircle, !selectedDistrictId ? styles.iconCircleActive : undefined]}>
              <AppIcon
                name="compass"
                size={18}
                color={!selectedDistrictId ? colors.textOnPrimary : colors.deepHarvestGreen}
                strokeWidth={2}
              />
            </View>
            <View style={styles.optionText}>
              <AppText variant="label" color="textPrimary">
                {locale === 'ta' ? 'அனைத்து மாவட்டங்களும்' : 'All Live Districts'}
              </AppText>
              <AppText variant="caption" color="textSecondary">
                {locale === 'ta'
                  ? 'சரிபார்க்கப்பட்ட அனைத்துப் பண்ணைகளையும் காண்க'
                  : 'Show verified farms across Tamil Nadu'}
              </AppText>
            </View>
            {!selectedDistrictId ? (
              <AppIcon name="check-circle" size={20} color={colors.deepHarvestGreen} strokeWidth={2.2} />
            ) : null}
          </Pressable>

          {districts.map((dist) => {
            const active = selectedDistrictId === dist.id;
            return (
              <Pressable
                key={dist.id}
                onPress={() => {
                  onSelect(dist.id);
                  onClose();
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                style={[styles.option, active ? styles.optionActive : undefined]}
              >
                <View style={[styles.iconCircle, active ? styles.iconCircleActive : undefined]}>
                  <AppIcon
                    name="map-pin"
                    size={18}
                    color={active ? colors.textOnPrimary : colors.terracottaAccent}
                    strokeWidth={2}
                  />
                </View>
                <View style={styles.optionText}>
                  <AppText variant="label" color="textPrimary">
                    {pickBilingualText({ en: dist.nameEn, ta: dist.nameTa }, locale)}
                  </AppText>
                  <AppText variant="caption" color="textMuted">
                    {dist.code}
                  </AppText>
                </View>
                {active ? (
                  <AppIcon
                    name="check-circle"
                    size={20}
                    color={colors.deepHarvestGreen}
                    strokeWidth={2.2}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  layer: {
    justifyContent: 'flex-end',
    zIndex: 20,
  },
  scrim: {
    backgroundColor: 'rgba(24, 36, 28, 0.42)',
  },
  sheet: {
    maxHeight: '70%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    gap: spacing.sm,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.borderStrong,
  },
  dragHandleArea: {
    paddingTop: 4,
    paddingBottom: 2,
    gap: spacing.xs,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingTop: 4,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.sandSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    maxHeight: 340,
  },
  listContent: {
    gap: spacing.xs,
    paddingBottom: spacing.xs,
  },
  option: {
    minHeight: 62,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  optionActive: {
    borderColor: colors.deepHarvestGreen,
    backgroundColor: colors.softSage,
  },
  iconCircle: {
    width: sizes.minTouchTarget - 4,
    height: sizes.minTouchTarget - 4,
    borderRadius: radius.pill,
    backgroundColor: colors.sandSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleActive: {
    backgroundColor: colors.deepHarvestGreen,
  },
  optionText: {
    flex: 1,
    gap: 2,
  },
});
