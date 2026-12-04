import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { PrimaryButton, QuietButton } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors } from '@/constants/theme';
import { usePlan } from '@/plan/plan-context';
import { sessionTitles } from '@/plan/training-week';

export default function WeekScreen() {
  const plan = usePlan();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (plan.status !== 'ready') {
    return <View testID="week-loading" style={styles.fill} />;
  }

  const days = plan.daysPerWeek;

  async function onClear() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await plan.clearDaysPerWeek();
    } catch {
      setError('沒有清除。再按一次。');
    } finally {
      setPending(false);
    }
  }

  return (
    <Screen testID="week-screen">
      <Text style={styles.title}>本週</Text>
      {days == null ? (
        <Text testID="week-empty" style={styles.body}>
          設定天數之後，這裡會列出每一天。
        </Text>
      ) : (
        <View testID="week-list" style={styles.list}>
          <Text style={styles.meta}>每週 {days} 天</Text>
          {sessionTitles(days).map((title, index) => (
            <View key={title} testID={`session-${index + 1}`} style={styles.card}>
              <Text style={styles.session}>{title}</Text>
              <Text style={styles.pendingLabel}>尚未排動作</Text>
            </View>
          ))}
        </View>
      )}
      <PrimaryButton
        label={days == null ? '設定每週天數' : '修改天數'}
        testID="open-setup"
        disabled={pending}
        onPress={() => router.push('/setup')}
      />
      {days == null ? null : (
        <QuietButton label="清除天數" testID="clear-days" disabled={pending} onPress={onClear} />
      )}
      {error == null ? null : (
        <Text testID="week-error" style={styles.error}>
          {error}
        </Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: colors.background,
  },
  title: {
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '700',
    color: colors.ink,
  },
  meta: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.muted,
  },
  body: {
    fontSize: 17,
    lineHeight: 26,
    color: colors.ink,
  },
  list: {
    gap: 12,
  },
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  session: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.ink,
  },
  pendingLabel: {
    fontSize: 14,
    color: colors.muted,
  },
  error: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.ink,
  },
});
