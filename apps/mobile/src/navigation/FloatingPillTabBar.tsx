import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Pressable, Text, View } from 'react-native';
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
    <View
      className="border-t border-border bg-card px-2 pt-2"
      style={{ paddingBottom: bottomPadding }}
    >
      <View className="flex-row items-center justify-between">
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
              className={`flex-1 items-center justify-center rounded-2xl py-1.5 ${
                isFocused ? 'bg-muted' : 'bg-transparent'
              }`}
            >
              <AppIcon
                name={meta.icon}
                size={21}
                color={isFocused ? colors.deepHarvestGreen : colors.textPrimary}
                strokeWidth={isFocused ? 2.3 : 1.9}
              />
              <Text
                numberOfLines={1}
                className={`mt-0.5 text-[11px] ${
                  isFocused
                    ? 'font-bold text-primary'
                    : 'font-medium text-muted-foreground'
                }`}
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
