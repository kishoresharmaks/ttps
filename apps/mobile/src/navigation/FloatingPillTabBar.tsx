import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon, type AppIconName } from '../components/ui';
import { colors } from '../theme';

const TAB_META: Record<string, { label: string; icon: AppIconName }> = {
  Discover: { label: 'Home', icon: 'home' },
  Explore: { label: 'Explore', icon: 'compass' },
  MyBookings: { label: 'Bookings', icon: 'ticket' },
  GroupsRewards: { label: 'Groups', icon: 'users' },
  Profile: { label: 'Profile', icon: 'user' },
};

function TabBarItem({
  label,
  icon,
  isFocused,
  accessibilityLabel,
  onPress,
  onLongPress,
}: {
  label: string;
  icon: AppIconName;
  isFocused: boolean;
  accessibilityLabel: string;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scale, {
      toValue: 0.93,
      speed: 40,
      bounciness: 0,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      damping: 22,
      stiffness: 320,
      mass: 0.8,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={isFocused ? { selected: true } : {}}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={styles.tabPressWrap}
    >
      <Animated.View
        style={[
          styles.tabItem,
          isFocused ? styles.tabItemActive : undefined,
          { transform: [{ scale }] },
        ]}
      >
        <AppIcon
          name={icon}
          size={21}
          color={isFocused ? colors.deepHarvestGreen : '#2C3730'}
          strokeWidth={isFocused ? 2.3 : 1.9}
        />
        <Text
          numberOfLines={1}
          style={[styles.label, isFocused ? styles.labelActive : styles.labelInactive]}
        >
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

export function FloatingPillTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, 8);

  return (
    <View style={[styles.bar, { paddingBottom: bottomPadding }]}>
      <View style={styles.row}>
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const options = descriptors[route.key]?.options;
          const meta = TAB_META[route.name] ?? {
            label: options?.title ?? route.name,
            icon: 'compass' as AppIconName,
          };

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <TabBarItem
              key={route.key}
              label={meta.label}
              icon={meta.icon}
              isFocused={isFocused}
              accessibilityLabel={options?.tabBarAccessibilityLabel ?? meta.label}
              onPress={onPress}
              onLongPress={onLongPress}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(37, 52, 43, 0.14)',
    paddingHorizontal: 8,
    paddingTop: 6,
    ...Platform.select({
      ios: {
        shadowColor: '#1E2B22',
        shadowOffset: { width: 0, height: -6 },
        shadowOpacity: 0.08,
        shadowRadius: 16,
      },
      android: {
        elevation: 12,
      },
    }),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
  },
  tabPressWrap: {
    flex: 1,
  },
  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    paddingVertical: 6,
    backgroundColor: 'transparent',
  },
  tabItemActive: {
    backgroundColor: '#E7EFE9',
  },
  label: {
    marginTop: 2,
    fontSize: 11,
    letterSpacing: 0.1,
  },
  labelActive: {
    color: colors.deepHarvestGreen,
    fontWeight: '700',
  },
  labelInactive: {
    color: '#4E5952',
    fontWeight: '500',
  },
});
