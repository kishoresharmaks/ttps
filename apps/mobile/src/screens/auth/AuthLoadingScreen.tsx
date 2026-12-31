import { StyleSheet, View } from 'react-native';
import { AppHeader, LoadingView } from '../../components/ui';
import { colors, spacing } from '../../theme';

export function AuthLoadingScreen() {
  return (
    <View style={styles.screen}>
      <AppHeader
        badge="TTPS Customer"
        title="Restoring your session"
        subtitle="Verifying your secure credentials..."
      />
      <View style={styles.center}>
        <LoadingView message="Checking saved session..." />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.warmAlabaster },
  center: { flex: 1, justifyContent: 'center', padding: spacing.lg },
});
