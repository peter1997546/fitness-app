import { router } from "expo-router";
import { dayCountForWeek, week, weekIdForDayCount, type DayCount } from "../domain/program";
import { useTraining } from "../state/training";
import { Choice } from "../ui/choice";
import { BorderButton, PrimaryButton, Screen } from "../ui/screen";
import { Stack } from "../ui/stack";
import { Surface } from "../ui/surface";
import { Text } from "../ui/text";

const COUNTS: readonly DayCount[] = [3, 4, 5, 6];

export default function Home() {
  const { program, state, setWeek } = useTraining();
  const selected = dayCountForWeek(state.weekId);
  const weekPlan = week(program, { weekId: state.weekId });

  return (
    <Screen testID="app-ready">
      <Text role="largeTitle">課表</Text>
      <Text role="body" tone="secondary">
        這週練的是種類。進場再選動作。
      </Text>
      <Stack direction="row" gap="sm" testID="week-day-count">
        {COUNTS.map((count) => {
          const on = count === selected;
          return (
            <Choice
              key={count}
              grow
              label={`${count} 天`}
              selected={on}
              onPress={() => setWeek(weekIdForDayCount(count))}
              accessibilityLabel={`${count} 天`}
            />
          );
        })}
      </Stack>
      {weekPlan.days.map((dayPlan) => (
        <Surface key={dayPlan.id}>
          <Text role="title">{dayPlan.label}</Text>
          <Text role="caption" tone="secondary">
            {dayPlan.blocks.length} 個種類
          </Text>
          <PrimaryButton
            label="開始"
            testID={`day-link-${dayPlan.id}`}
            onPress={() => router.push({ pathname: "/day/[dayId]", params: { dayId: dayPlan.id } })}
          />
        </Surface>
      ))}
      <BorderButton label="動作庫" onPress={() => router.push({ pathname: "/movements" })} />
    </Screen>
  );
}
