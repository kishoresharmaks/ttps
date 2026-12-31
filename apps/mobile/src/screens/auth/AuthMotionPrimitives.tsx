import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { AppIcon, AppText } from '../../components/ui';
import { colors, sizes, spacing, typography } from '../../theme';

export function triggerShake(value: Animated.Value) {
  value.setValue(0);
  Animated.sequence([
    Animated.timing(value, { toValue: -9, duration: 50, useNativeDriver: true }),
    Animated.timing(value, { toValue: 9, duration: 60, useNativeDriver: true }),
    Animated.timing(value, { toValue: -6, duration: 60, useNativeDriver: true }),
    Animated.timing(value, { toValue: 6, duration: 60, useNativeDriver: true }),
    Animated.timing(value, { toValue: 0, duration: 50, useNativeDriver: true }),
  ]).start();
}

function BloomOrb({
  id,
  color,
  size,
  from,
  to,
  duration,
}: {
  id: string;
  color: string;
  size: number;
  from: [number, number];
  to: [number, number];
  duration: number;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, {
          toValue: 1,
          duration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(progress, {
          toValue: 0,
          duration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [duration, progress]);

  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [from[0], to[0]] });
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [from[1], to[1]] });
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.bloom,
        {
          width: size,
          height: size,
          transform: [{ translateX }, { translateY }, { scale }],
        },
      ]}
    >
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={0.28} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={size} height={size} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

export function AuthBlooms() {
  return (
    <View pointerEvents="none" style={styles.blooms}>
      <BloomOrb
        id="ttps-bloom-green"
        color={colors.deepHarvestGreen}
        size={340}
        from={[-120, -130]}
        to={[-65, -90]}
        duration={6800}
      />
      <BloomOrb
        id="ttps-bloom-terra"
        color={colors.terracottaAccent}
        size={300}
        from={[150, -110]}
        to={[105, -60]}
        duration={8600}
      />
    </View>
  );
}

export interface FloatingFieldProps extends Omit<TextInputProps, 'value' | 'onChangeText'> {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  error?: string | null;
  valid?: boolean;
  helperText?: string;
  trailing?: ReactNode;
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
}

export function FloatingField({
  label,
  value,
  onChangeText,
  error,
  valid,
  helperText,
  trailing,
  inputRef,
  editable = true,
  ...rest
}: FloatingFieldProps) {
  const [focused, setFocused] = useState(false);
  const lift = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(lift, {
      toValue: focused || value.length > 0 ? 1 : 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [focused, value, lift]);

  const translateY = lift.interpolate({ inputRange: [0, 1], outputRange: [0, -12] });
  const scale = lift.interpolate({ inputRange: [0, 1], outputRange: [1, 0.82] });

  return (
    <View>
      <View
        style={[
          styles.field,
          focused ? styles.fieldFocused : undefined,
          error ? styles.fieldErrorBorder : undefined,
          !editable ? styles.fieldDisabled : undefined,
        ]}
      >
        <View style={styles.fieldBody}>
          <Animated.Text
            pointerEvents="none"
            style={[
              styles.fieldLabel,
              {
                color: error
                  ? colors.error
                  : focused
                    ? colors.deepHarvestGreen
                    : colors.textMuted,
                transform: [{ translateY }, { scale }],
              },
            ]}
          >
            {label}
          </Animated.Text>
          <TextInput
            ref={inputRef}
            {...rest}
            editable={editable}
            value={value}
            onChangeText={onChangeText}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            accessibilityLabel={label}
            placeholder={focused ? rest.placeholder : undefined}
            placeholderTextColor={colors.textMuted}
            selectionColor={colors.deepHarvestGreen}
            style={[
              styles.fieldInput,
              Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
            ]}
          />
        </View>

        {valid && !trailing ? (
          <View style={styles.validTick}>
            <AppIcon name="check-circle" size={18} color={colors.success} strokeWidth={2.4} />
          </View>
        ) : null}

        {trailing}
      </View>

      {error ? (
        <AppText variant="caption" color="error" style={styles.fieldMsg} accessibilityRole="alert">
          {error}
        </AppText>
      ) : helperText ? (
        <AppText variant="caption" color="textMuted" style={styles.fieldMsg}>
          {helperText}
        </AppText>
      ) : null}
    </View>
  );
}

export type AuthSubmitStatus = 'idle' | 'loading' | 'done';

export function AuthSubmitButton({
  status,
  label,
  doneLabel,
  onPress,
}: {
  status: AuthSubmitStatus;
  label: string;
  doneLabel: string;
  onPress: () => void;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: status === 'loading', disabled: status !== 'idle' }}
      disabled={status !== 'idle'}
      onPress={onPress}
      onPressIn={() =>
        Animated.spring(scale, { toValue: 0.97, useNativeDriver: true }).start()
      }
      onPressOut={() =>
        Animated.spring(scale, { toValue: 1, useNativeDriver: true }).start()
      }
    >
      <Animated.View
        style={[
          styles.submit,
          status === 'done' ? styles.submitDone : styles.submitIdle,
          { transform: [{ scale }] },
        ]}
      >
        {status === 'loading' ? (
          <ActivityIndicator size="small" color={colors.warmAlabaster} />
        ) : status === 'done' ? (
          <View style={styles.submitContent}>
            <AppIcon name="check-circle" size={20} color={colors.warmAlabaster} strokeWidth={2.5} />
            <AppText variant="button" color="textOnPrimary">
              {doneLabel}
            </AppText>
          </View>
        ) : (
          <View style={styles.submitContent}>
            <AppText variant="button" color="textOnPrimary">
              {label}
            </AppText>
            <AppIcon name="arrow-right" size={18} color={colors.warmAlabaster} strokeWidth={2.4} />
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  blooms: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 360,
    overflow: 'hidden',
  },
  bloom: {
    position: 'absolute',
  },
  field: {
    minHeight: 60,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  fieldFocused: {
    borderColor: colors.deepHarvestGreen,
  },
  fieldErrorBorder: {
    borderColor: colors.error,
  },
  fieldDisabled: {
    backgroundColor: colors.disabledBg,
  },
  fieldBody: {
    flex: 1,
    minHeight: 56,
    justifyContent: 'center',
  },
  fieldLabel: {
    position: 'absolute',
    left: 0,
    fontSize: 15,
    fontWeight: '500',
  },
  fieldInput: {
    ...typography.body,
    paddingTop: 18,
    paddingBottom: 6,
    color: colors.textPrimary,
  },
  fieldMsg: {
    marginTop: 5,
    marginLeft: 4,
  },
  validTick: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  submit: {
    minHeight: sizes.buttonHeight + 10,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  submitIdle: {
    backgroundColor: colors.deepHarvestGreen,
  },
  submitDone: {
    backgroundColor: colors.success,
  },
  submitContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
});
