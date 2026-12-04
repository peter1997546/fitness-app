import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { dayCountForWeek, week, weekIdForDayCount, type DayCount } from "../domain/program";
import { useTraining } from "../state/training";
import { BorderButton, PrimaryButton, Screen } from "../ui/screen";
import { theme } from "../ui/theme";

const COUNTS: readonly DayCount[] = [3, 4, 5, 6];

export default function Home() {
  const { program, state, setWeek } = useTraining();
  const selected = dayCountForWeek(state.weekId);
  const weekPlan = week(program, { weekId: state.weekId });

  return (
    <Screen testID="app-ready">
      <Text style={styles.title}>課表</Text>
      <Text style={styles.line}>這週練的是種類。進場再選動作。</Text>
      <View testID="week-day-count" style={styles.counts}>
        {COUNTS.map((count) => {
          const on = count === selected;
          return (
            <Pressable
              key={count}
              accessibilityRole="button"
              onPress={() => setWeek(weekIdForDayCount(count))}
              style={[styles.count, on ? styles.countOn : styles.countOff]}
            >
              <Text style={on ? styles.countOnText : styles.countOffText}>{count} 天</Text>
            </Pressable>
          );
        })}
      </View>
      {weekPlan.days.map((dayPlan) => (
        <View key={dayPlan.id} style={styles.day}>
          <Text style={styles.dayLabel}>{dayPlan.label}</Text>
          <Text style={styles.muted}>{dayPlan.blocks.length} 個種類</Text>
          <PrimaryButton
            label="開始"
            testID={`day-link-${dayPlan.id}`}
            onPress={() =>
              router.push({ pathname: "/day/[dayId]", params: { dayId: dayPlan.id } })
            }
          />
        </View>
      ))}
      <BorderButton label="動作庫" onPress={() => router.push({ pathname: "/movements" })} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: theme.title,
    fontWeight: "700",
    color: theme.ink,
  },
  line: {
    fontSize: 16,
    color: theme.muted,
  },
  counts: {
    flexDirection: "row",
    gap: 8,
  },
  count: {
    flex: 1,
    minHeight: theme.button,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  countOn: {
    backgroundColor: theme.accent,
  },
  countOff: {
    backgroundColor: theme.background,
    borderWidth: 1,
    borderColor: theme.line,
  },
  countOnText: {
    color: theme.background,
    fontSize: 16,
    fontWeight: "700",
  },
  countOffText: {
    color: theme.ink,
    fontSize: 16,
    fontWeight: "700",
  },
  day: {
    gap: 8,
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 8,
    padding: 16,
  },
  dayLabel: {
    fontSize: theme.setIndex,
    fontWeight: "700",
    color: theme.ink,
  },
  muted: {
    fontSize: 16,
    color: theme.muted,
  },
});
