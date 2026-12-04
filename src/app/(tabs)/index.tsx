import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors } from '@/constants/theme';
import { usePlan } from '@/plan/plan-context';
import { formatTrainingDate } from '@/plan/training-date';

export default function TodayScreen() {
  const plan = usePlan();
  const router = useRouter();

  if (plan.status !== 'ready') {
    return <View testID="today-loading" style={styles.fill} />;
  }

  const days = plan.daysPerWeek;

  return (
    <Screen testID="today-screen">
      <Text style={styles.kicker}>{formatTrainingDate(new Date())}</Text>
      <Text style={styles.title}>今天</Text>
      {days == null ? (
        <Text testID="today-empty" style={styles.body}>
          還沒有每週天數。先設定每週練幾天，動作稍後再排。
        </Text>
      ) : (
        <View testID="today-ready" style={styles.block}>
          <Text style={styles.stat}>每週 {days} 天</Text>
          <Text style={styles.body}>今天的動作還沒排。</Text>
        </View>
      )}
      <PrimaryButton
        label={days == null ? '設定每週天數' : '修改天數'}
        testID="open-setup"
        onPress={() => router.push('/setup')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: colors.background,
  },
  kicker: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.4,
    color: colors.muted,
  },
  title: {
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '700',
    color: colors.ink,
  },
  block: {
    gap: 8,
  },
  stat: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '600',
    color: colors.ink,
  },
  body: {
    fontSize: 17,
    lineHeight: 26,
    color: colors.ink,
  },
});
