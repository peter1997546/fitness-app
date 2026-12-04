import { router } from "expo-router";
import { useTraining } from "../state/training";
import { BorderButton, PrimaryButton, Screen } from "../ui/screen";
import { Surface } from "../ui/surface";
import { Text } from "../ui/text";

export default function Home() {
  const { state } = useTraining();
  const days = state.plan?.week.days ?? [];

  return (
    <Screen testID="app-ready">
      <Text role="largeTitle">課表</Text>
      {days.map((dayPlan) => (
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
      {state.plan ? <BorderButton label="動作庫" onPress={() => router.push({ pathname: "/movements" })} /> : null}
    </Screen>
  );
}
