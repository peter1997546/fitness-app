import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TodayTabIcon, WeekTabIcon } from '@/components/tab-icons';
import { colors } from '@/constants/theme';

export default function TabsLayout() {
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarAllowFontScaling: false,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.line,
          height: 72 + insets.bottom,
          paddingTop: 6,
          paddingBottom: insets.bottom,
        },
        tabBarLabelStyle: {
          fontSize: 13,
          lineHeight: 18,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: '今天',
          tabBarIcon: ({ color }) => <TodayTabIcon color={color} />,
        }}
      />
      <Tabs.Screen
        name="week"
        options={{
          title: '本週',
          tabBarIcon: ({ color }) => <WeekTabIcon color={color} />,
        }}
      />
    </Tabs>
  );
}
