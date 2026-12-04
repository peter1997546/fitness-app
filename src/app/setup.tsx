import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { colors } from '@/constants/theme';
import { usePlan } from '@/plan/plan-context';
import { DAY_COUNTS, type DayCount } from '@/plan/training-week';

export default function SetupScreen() {
  const plan = usePlan();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (plan.status !== 'ready') {
    return <View testID="setup-loading" style={styles.fill} />;
  }

  async function onSelect(count: DayCount) {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await plan.setDaysPerWeek(count);
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch {
      setError('沒有儲存。再按一次。');
      setPending(false);
    }
  }

  return (
    <Screen testID="setup-screen" edges={['left', 'right', 'bottom']}>
      <Text style={styles.title}>每週練幾天？</Text>
      <Text style={styles.body}>只記住天數。動作和組數之後再排。</Text>
      <View style={styles.options}>
        {DAY_COUNTS.map((count) => {
          const selected = plan.daysPerWeek === count;
          return (
            <Pressable
              key={count}
              accessibilityRole="button"
              accessibilityLabel={selected ? `${count} 天，目前` : `${count} 天`}
              accessibilityState={{ selected, disabled: pending, busy: pending }}
              disabled={pending}
              testID={`day-count-${count}`}
              onPress={() => onSelect(count)}
              style={({ pressed }) => [
                styles.option,
                selected && styles.optionSelected,
                pressed && !pending && styles.optionPressed,
              ]}
            >
              <Text style={styles.optionLabel}>{count} 天</Text>
              {selected ? <Text style={styles.current}>目前</Text> : null}
            </Pressable>
          );
        })}
      </View>
      {error == null ? null : (
        <Text testID="setup-error" style={styles.error}>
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
    fontSize: 34,
    lineHeight: 42,
    fontWeight: '700',
    color: colors.ink,
  },
  body: {
    fontSize: 17,
    lineHeight: 26,
    color: colors.ink,
  },
  options: {
    gap: 12,
  },
  option: {
    minHeight: 64,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  optionSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.accentWash,
  },
  optionPressed: {
    opacity: 0.72,
  },
  optionLabel: {
    fontSize: 20,
    fontWeight: '600',
    color: colors.ink,
  },
  current: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.accent,
  },
  error: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.ink,
  },
});
