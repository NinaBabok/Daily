import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useCSSVariable } from 'uniwind';

import { UiIcon } from '@/src/shared/ui/UiIcon';

export default function TabLayout() {
  const { t } = useTranslation();
  const [surface, border, subtle, accent] = useCSSVariable([
    '--color-daily-surface',
    '--color-daily-border',
    '--color-daily-subtle',
    '--color-daily-accent',
  ]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: accent ?? '#6C63FF',
        tabBarInactiveTintColor: subtle ?? '#898696',
        tabBarStyle: { backgroundColor: surface ?? '#FFFFFF', borderTopColor: border ?? '#F0EEF5' },
        tabBarLabelStyle: { fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('navigation.today'),
          tabBarAccessibilityLabel: t('navigation.today'),
          tabBarButtonTestID: 'tab-today',
          tabBarIcon: ({ color, size }) => <UiIcon name="calendar" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="two"
        options={{
          title: t('navigation.insights'),
          tabBarAccessibilityLabel: t('navigation.insights'),
          tabBarButtonTestID: 'tab-insights',
          tabBarIcon: ({ color, size }) => <UiIcon name="chart" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t('navigation.settings'),
          tabBarAccessibilityLabel: t('navigation.settings'),
          tabBarButtonTestID: 'tab-settings',
          tabBarIcon: ({ color, size }) => (
            <UiIcon name="sliders" color={color} size={size} backgroundColor={surface ?? '#FFFFFF'} />
          ),
        }}
      />
    </Tabs>
  );
}
