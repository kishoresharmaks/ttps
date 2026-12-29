import '../global.css';
import * as Updates from 'expo-updates';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AuthProvider } from './auth/AuthContext';
import { GluestackUIProvider } from './components/ui/gluestack-ui-provider';
import { AppNavigator } from './navigation/AppNavigator';

export default function App() {
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    let active = true;
    void (async () => {
      try {
        const result = await Updates.checkForUpdateAsync();
        if (!active || !result.isAvailable) return;
        await Updates.fetchUpdateAsync();
        if (active) setUpdateReady(true);
      } catch {
        // Ignore offline / transient OTA check failures silently
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <GluestackUIProvider>
      <AuthProvider>
        <View style={styles.root}>
          <AppNavigator />
          {updateReady ? (
            <View style={styles.updateBanner}>
              <Text style={styles.updateText}>New version ready</Text>
              <View style={styles.updateActions}>
                <Pressable
                  onPress={() => setUpdateReady(false)}
                  hitSlop={8}
                  style={styles.laterBtn}
                >
                  <Text style={styles.laterText}>Later</Text>
                </Pressable>
                <Pressable
                  onPress={() => void Updates.reloadAsync()}
                  style={styles.restartBtn}
                >
                  <Text style={styles.restartText}>Restart</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      </AuthProvider>
    </GluestackUIProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  updateBanner: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 84,
    borderRadius: 18,
    backgroundColor: '#133822',
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    elevation: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 14,
  },
  updateText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  updateActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  laterBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  laterText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#C7DACD',
  },
  restartBtn: {
    borderRadius: 14,
    backgroundColor: '#D7A85B',
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  restartText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#133822',
  },
});
