import { useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Image,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { APP_LOGO_SOURCE } from '../../lib/brand-assets';

export function AuthLoadingScreen() {
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.95)).current;

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduceMotion) => {
      if (!active) return;
      if (reduceMotion) {
        opacity.setValue(1);
        scale.setValue(1);
        return;
      }
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 380,
          useNativeDriver: true,
        }),
        Animated.spring(scale, {
          toValue: 1,
          damping: 22,
          stiffness: 180,
          mass: 0.9,
          useNativeDriver: true,
        }),
      ]).start();
    });
    return () => {
      active = false;
    };
  }, [opacity, scale]);

  return (
    <View style={styles.screen} accessibilityRole="progressbar" accessibilityLabel="Loading TTPS">
      <StatusBar barStyle="dark-content" />
      <Animated.View style={[styles.center, { opacity, transform: [{ scale }] }]}>
        <View style={styles.logoFrame}>
          <Image
            source={APP_LOGO_SOURCE}
            style={styles.logo}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
          />
        </View>
        <Text style={styles.title}>Thatha Thottam</Text>
        <Text style={styles.subtitle}>Patti Samayal</Text>
      </Animated.View>
      <View style={styles.footer}>
        <ActivityIndicator size="small" color="#1A442B" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  logoFrame: {
    width: 148,
    height: 148,
    borderRadius: 34,
    backgroundColor: '#FAEFD8',
    shadowColor: '#13261A',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.08,
    shadowRadius: 28,
    elevation: 6,
    marginBottom: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    width: 148,
    height: 148,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.44,
    color: '#133822',
    lineHeight: 28,
  },
  subtitle: {
    marginTop: 2,
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: 0.28,
    color: '#8B5A2B',
    lineHeight: 20,
  },
  footer: {
    position: 'absolute',
    bottom: 56,
    alignItems: 'center',
  },
});
