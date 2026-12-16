import '../global.css';

import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';
import { SafeAreaListener, SafeAreaProvider } from 'react-native-safe-area-context';
import { Uniwind } from 'uniwind';

import '@/src/features/reminders/data/configureNotifications';
import { migrateDatabase } from '@/src/features/habits/data/migrations';
import { LocaleProvider } from '@/src/shared/i18n/LocaleProvider';
import { ThemeProvider } from '@/src/shared/theme/ThemeProvider';
import { HabitReminderReconciler } from '@/src/features/reminders/ui/HabitReminderReconciler';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  // Ensure that reloading on `/modal` keeps a back button present.
  anchor: '(tabs)',
};

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SafeAreaListener onChange={({ insets }) => Uniwind.updateInsets(insets)}>
        <SQLiteProvider databaseName="daily.db" onInit={migrateDatabase}>
          <StatusBar style="auto" />
          <ThemeProvider>
            <LocaleProvider>
              <HabitReminderReconciler />
              <Stack>
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                <Stack.Screen name="habits/[habitId]" options={{ headerShown: false }} />
                <Stack.Screen name="habit-reminders" options={{ headerShown: false }} />
              </Stack>
            </LocaleProvider>
          </ThemeProvider>
        </SQLiteProvider>
      </SafeAreaListener>
    </SafeAreaProvider>
  );
}
