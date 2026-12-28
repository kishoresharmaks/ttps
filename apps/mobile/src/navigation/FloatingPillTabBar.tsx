import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options?.tabBarAccessibilityLabel ?? meta.label}
              onPress={onPress}
              onLongPress={onLongPress}
              style={[styles.tabItem, isFocused ? styles.tabItemActive : undefined]}
            >
              <AppIcon
                name={meta.icon}
                size={21}
                color={isFocused ? colors.deepHarvestGreen : '#2C3730'}
                strokeWidth={isFocused ? 2.3 : 1.9}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  isFocused ? styles.labelActive : styles.labelInactive,
                ]}
              >
                {meta.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E8E2D5',
    paddingHorizontal: 8,
    paddingTop: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
  },
  tabItem: {
    flex: 1,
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
  },
  labelActive: {
    color: colors.deepHarvestGreen,
    fontWeight: '700',
  },
  labelInactive: {
    color: '#5C6760',
    fontWeight: '500',
  },
});
