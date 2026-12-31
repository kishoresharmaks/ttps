import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer, Theme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ReactNode, useEffect, useState } from 'react';
import { StatusBar } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { AppIcon } from '../components/ui';
import {
  hasSeenWelcomeOnboarding,
  markWelcomeOnboardingSeen,
} from '../lib/onboarding-storage';
import { DiscoverScreen } from '../screens/DiscoverScreen';
import { ExploreScreen } from '../screens/ExploreScreen';
import { FarmDetailsScreen } from '../screens/FarmDetailsScreen';
import { FarmerProfileScreen } from '../screens/FarmerProfileScreen';
import { GroupsAndRewardsScreen } from '../screens/GroupsAndRewardsScreen';
import { MyBookingsScreen } from '../screens/MyBookingsScreen';
import { ProfileFoundationScreen } from '../screens/NavigationFoundationViews';
import { WelcomeCarouselScreen } from '../screens/WelcomeCarouselScreen';
import { AuthFlowScreen } from '../screens/auth/AuthFlowScreen';
import { AuthLoadingScreen } from '../screens/auth/AuthLoadingScreen';
import { BookingCancellationScreen } from '../screens/booking/BookingCancellationScreen';
import { BookingFlowScreen } from '../screens/booking/BookingFlowScreen';
import { BookingHoldScreen } from '../screens/booking/BookingHoldScreen';
import { BookingPassScreen } from '../screens/booking/BookingPassScreen';
import { BookingReviewScreen } from '../screens/booking/BookingReviewScreen';
import { RefundDetailsScreen } from '../screens/booking/RefundDetailsScreen';
import { colors } from '../theme';
import { FloatingPillTabBar } from './FloatingPillTabBar';
import { MainTabParamList, RootStackParamList } from './navigation.types';

const RootStack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

const vayalNavTheme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.deepHarvestGreen,
    background: colors.warmAlabaster,
    card: colors.surface,
    text: colors.textPrimary,
    border: colors.border,
    notification: colors.terracottaAccent,
  },
};

const TAB_ICON_SIZE = 22;

function ProtectedGate({
  destinationHint,
  children,
}: {
  destinationHint: string;
  children: ReactNode;
}) {
  const { isLoading, isAuthenticated, locale } = useAuth();

  if (isLoading) {
    return <AuthLoadingScreen />;
  }
  if (!isAuthenticated) {
    return <AuthFlowScreen locale={locale} destinationHint={destinationHint} />;
  }
  return <>{children}</>;
}

function MainTabsNavigator() {
  const { user, profile, locale, setLocale, refreshProfile, logout } = useAuth();

  return (
    <Tab.Navigator
      backBehavior="history"
      tabBar={(props) => <FloatingPillTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.deepHarvestGreen,
        tabBarInactiveTintColor: colors.textMuted,
      }}
    >
      <Tab.Screen
        name="Discover"
        options={{
          title: 'Discover',
          tabBarAccessibilityLabel: 'Discover farms',
          tabBarIcon: ({ focused }) => (
            <AppIcon
              name="home"
              size={TAB_ICON_SIZE}
              color={focused ? colors.deepHarvestGreen : colors.textMuted}
              strokeWidth={focused ? 2.1 : 1.8}
            />
          ),
        }}
      >
        {({ navigation }) => (
          <DiscoverScreen
            locale={locale}
            onChangeLocale={setLocale}
            onOpenFarm={(slug) => {
              const parent = navigation.getParent();
              parent?.navigate('FarmDetails', { slug });
            }}
            onOpenExplore={(params) => navigation.navigate('Explore', params)}
            onOpenBookings={() => navigation.navigate('MyBookings')}
            onOpenGroupsRewards={() => navigation.navigate('GroupsRewards')}
          />
        )}
      </Tab.Screen>

      <Tab.Screen
        name="Explore"
        options={{
          title: 'Explore',
          tabBarAccessibilityLabel: 'Explore districts and filters',
          tabBarIcon: ({ focused }) => (
            <AppIcon
              name="compass"
              size={TAB_ICON_SIZE}
              color={focused ? colors.deepHarvestGreen : colors.textMuted}
              strokeWidth={focused ? 2.1 : 1.8}
            />
          ),
        }}
      >
        {({ navigation, route }) => (
          <ExploreScreen
            locale={locale}
            initialParams={route.params}
            onOpenFarm={(slug) => {
              const parent = navigation.getParent();
              parent?.navigate('FarmDetails', { slug });
            }}
          />
        )}
      </Tab.Screen>

      <Tab.Screen
        name="MyBookings"
        options={{
          title: 'My Bookings',
          tabBarAccessibilityLabel: 'My Bookings',
          tabBarIcon: ({ focused }) => (
            <AppIcon
              name="ticket"
              size={TAB_ICON_SIZE}
              color={focused ? colors.deepHarvestGreen : colors.textMuted}
              strokeWidth={focused ? 2.1 : 1.8}
            />
          ),
        }}
      >
        {({ navigation }) => (
          <ProtectedGate destinationHint="My Bookings">
            <MyBookingsScreen
              locale={locale}
              onOpenBooking={(bookingId) => {
                const parent = navigation.getParent();
                parent?.navigate('BookingHold', { bookingId });
              }}
              onOpenPass={(bookingId) => {
                const parent = navigation.getParent();
                parent?.navigate('BookingPass', { bookingId });
              }}
              onOpenCancel={(bookingId) => {
                const parent = navigation.getParent();
                parent?.navigate('BookingCancellation', { bookingId });
              }}
              onOpenRefund={(bookingId) => {
                const parent = navigation.getParent();
                parent?.navigate('RefundDetails', { bookingId });
              }}
              onOpenReview={(bookingId) => {
                const parent = navigation.getParent();
                parent?.navigate('BookingReview', { bookingId });
              }}
              onExploreFarms={() => navigation.navigate('Explore')}
            />
          </ProtectedGate>
        )}
      </Tab.Screen>

      <Tab.Screen
        name="GroupsRewards"
        options={{
          title: 'Groups & Points',
          tabBarAccessibilityLabel: 'Group programs and loyalty points',
          tabBarIcon: ({ focused }) => (
            <AppIcon
              name="users"
              size={TAB_ICON_SIZE}
              color={focused ? colors.deepHarvestGreen : colors.textMuted}
              strokeWidth={focused ? 2.1 : 1.8}
            />
          ),
        }}
      >
        {({ navigation }) => (
          <ProtectedGate destinationHint="Groups & Rewards">
            <GroupsAndRewardsScreen
              locale={locale}
              onOpenBooking={(bookingId) => {
                const parent = navigation.getParent();
                parent?.navigate('BookingHold', { bookingId });
              }}
            />
          </ProtectedGate>
        )}
      </Tab.Screen>

      <Tab.Screen
        name="Profile"
        options={{
          title: 'Profile',
          tabBarAccessibilityLabel: 'Profile and preferences',
          tabBarIcon: ({ focused }) => (
            <AppIcon
              name="user"
              size={TAB_ICON_SIZE}
              color={focused ? colors.deepHarvestGreen : colors.textMuted}
              strokeWidth={focused ? 2.1 : 1.8}
            />
          ),
        }}
      >
        {({ navigation }) => (
          <ProtectedGate destinationHint="your Profile">
            <ProfileFoundationScreen
              locale={locale}
              onChangeLocale={setLocale}
              profile={profile}
              emailFallback={user?.email ?? null}
              onRefreshProfile={refreshProfile}
              onLogout={logout}
              onOpenBookings={() => navigation.navigate('MyBookings')}
              onOpenGroupsRewards={() => navigation.navigate('GroupsRewards')}
            />
          </ProtectedGate>
        )}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

function BookingAuthGateScreen({
  slug,
  experienceId,
  onAuthenticated,
}: {
  slug: string;
  experienceId?: string;
  onAuthenticated: (target: { slug: string; experienceId?: string }) => void;
}) {
  const { isLoading, isAuthenticated, locale } = useAuth();

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      onAuthenticated({ slug, experienceId });
    }
  }, [isLoading, isAuthenticated, slug, experienceId, onAuthenticated]);

  if (isLoading) {
    return <AuthLoadingScreen />;
  }
  return <AuthFlowScreen locale={locale} destinationHint="your Farm Booking" />;
}

export function AppNavigator() {
  const { isAuthenticated, locale, setLocale } = useAuth();
  const [onboardingState, setOnboardingState] = useState<'loading' | 'welcome' | 'done'>('loading');
  const [openAuthAfterWelcome, setOpenAuthAfterWelcome] = useState(false);

  useEffect(() => {
    let active = true;
    void hasSeenWelcomeOnboarding().then((seen) => {
      if (!active) return;
      setOnboardingState(seen ? 'done' : 'welcome');
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (isAuthenticated && openAuthAfterWelcome) {
      setOpenAuthAfterWelcome(false);
    }
  }, [isAuthenticated, openAuthAfterWelcome]);

  if (onboardingState === 'loading') {
    return (
      <SafeAreaProvider>
        <StatusBar barStyle="dark-content" />
        <AuthLoadingScreen />
      </SafeAreaProvider>
    );
  }

  if (onboardingState === 'welcome' && !isAuthenticated) {
    return (
      <SafeAreaProvider>
        <WelcomeCarouselScreen
          locale={locale}
          onChangeLocale={setLocale}
          isAuthenticated={isAuthenticated}
          onComplete={() => {
            void markWelcomeOnboardingSeen();
            setOnboardingState('done');
          }}
          onSignIn={() => {
            void markWelcomeOnboardingSeen();
            if (!isAuthenticated) {
              setOpenAuthAfterWelcome(true);
            }
            setOnboardingState('done');
          }}
        />
      </SafeAreaProvider>
    );
  }

  if (openAuthAfterWelcome && !isAuthenticated) {
    return (
      <SafeAreaProvider>
        <StatusBar barStyle="dark-content" />
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.warmAlabaster }} edges={['top']}>
          <AuthFlowScreen locale={locale} destinationHint="your TTPS account" />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.warmAlabaster }} edges={['top']}>
        <NavigationContainer theme={vayalNavTheme}>
          <RootStack.Navigator screenOptions={{ headerShown: false }}>
            <RootStack.Screen name="MainTabs" component={MainTabsNavigator} />
            <RootStack.Screen name="FarmDetails">
              {({ route, navigation }) => (
                <FarmDetailsScreen
                  slug={route.params.slug}
                  locale={locale}
                  onBack={() => navigation.goBack()}
                  onOpenFarmer={(farmerId) => navigation.navigate('FarmerProfile', { farmerId })}
                  onBookExperience={(experienceId) => {
                    if (isAuthenticated) {
                      navigation.navigate('BookingFlow', {
                        slug: route.params.slug,
                        experienceId,
                      });
                    } else {
                      navigation.navigate('BookingAuthGate', {
                        slug: route.params.slug,
                        experienceId,
                      });
                    }
                  }}
                />
              )}
            </RootStack.Screen>
            <RootStack.Screen name="FarmerProfile">
              {({ route, navigation }) => (
                <FarmerProfileScreen
                  farmerId={route.params.farmerId}
                  locale={locale}
                  onBack={() => navigation.goBack()}
                  onOpenFarm={(slug) => navigation.push('FarmDetails', { slug })}
                />
              )}
            </RootStack.Screen>
                        <RootStack.Screen name="BookingAuthGate">
              {({ route, navigation }) => (
                <BookingAuthGateScreen
                  slug={route.params.slug}
                  experienceId={route.params.experienceId}
                  onAuthenticated={(target) => navigation.replace('BookingFlow', target)}
                />
              )}
            </RootStack.Screen>
                        <RootStack.Screen name="BookingFlow">
              {({ route, navigation }) => (
                <ProtectedGate destinationHint="Farm Booking">
                  <BookingFlowScreen
                    slug={route.params.slug}
                    initialExperienceId={route.params.experienceId}
                    locale={locale}
                    onBack={() => navigation.goBack()}
                    onHoldCreated={(bookingId) => navigation.replace('BookingHold', { bookingId })}
                  />
                </ProtectedGate>
              )}
            </RootStack.Screen>
                        <RootStack.Screen name="BookingHold">
              {({ route, navigation }) => (
                <ProtectedGate destinationHint="Booking Summary">
                  <BookingHoldScreen
                    bookingId={route.params.bookingId}
                    locale={locale}
                    onBack={() => navigation.goBack()}
                    onBookAnotherDate={(farmSlug) =>
                      navigation.replace('BookingFlow', { slug: farmSlug })
                    }
                    onOpenMyBookings={() =>
                      navigation.navigate('MainTabs', { screen: 'MyBookings' })
                    }
                    onOpenPass={(bookingId) => navigation.navigate('BookingPass', { bookingId })}
                    onOpenCancel={(bookingId) =>
                      navigation.navigate('BookingCancellation', { bookingId })
                    }
                    onOpenRefund={(bookingId) =>
                      navigation.navigate('RefundDetails', { bookingId })
                    }
                    onOpenReview={(bookingId) =>
                      navigation.navigate('BookingReview', { bookingId })
                    }
                  />
                </ProtectedGate>
              )}
            </RootStack.Screen>
                        <RootStack.Screen name="BookingPass">
              {({ route, navigation }) => (
                <ProtectedGate destinationHint="Digital Gate Pass">
                  <BookingPassScreen
                    bookingId={route.params.bookingId}
                    locale={locale}
                    onBack={() => navigation.goBack()}
                  />
                </ProtectedGate>
              )}
            </RootStack.Screen>
                        <RootStack.Screen name="BookingCancellation">
              {({ route, navigation }) => (
                <ProtectedGate destinationHint="Booking Cancellation">
                  <BookingCancellationScreen
                    bookingId={route.params.bookingId}
                    locale={locale}
                    onBack={() => navigation.goBack()}
                    onOpenRefundDetails={(bookingId) =>
                      navigation.replace('RefundDetails', { bookingId })
                    }
                  />
                </ProtectedGate>
              )}
            </RootStack.Screen>
                        <RootStack.Screen name="RefundDetails">
              {({ route, navigation }) => (
                <ProtectedGate destinationHint="Refund Details">
                  <RefundDetailsScreen
                    bookingId={route.params.bookingId}
                    locale={locale}
                    onBack={() => navigation.goBack()}
                  />
                </ProtectedGate>
              )}
            </RootStack.Screen>
                        <RootStack.Screen name="BookingReview">
              {({ route, navigation }) => (
                <ProtectedGate destinationHint="Verified Review">
                  <BookingReviewScreen
                    bookingId={route.params.bookingId}
                    locale={locale}
                    onBack={() => navigation.goBack()}
                  />
                </ProtectedGate>
              )}
            </RootStack.Screen>
                      </RootStack.Navigator>
        </NavigationContainer>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
