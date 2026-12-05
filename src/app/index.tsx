import { router } from "expo-router";
import type { AppState } from "../domain/session";
import { useTraining } from "../state/training";
import { BorderButton, PrimaryButton, Screen } from "../ui/screen";
import { Surface } from "../ui/surface";
import { Text } from "../ui/text";

function gymName(state: AppState): string | null {
  if (!state.currentGymId) return null;
  return state.gyms.find((item) => item.id === state.currentGymId)?.name ?? null;
}

export default function Home() {
  const { state } = useTraining();
  const currentGym = gymName(state);
  if (!state.plan) {
    return (
      <Screen testID="app-ready">
        <Text role="largeTitle">課表</Text>
        <Text role="body" tone="secondary">
          排完之後，打開 App 會看到正在用的這一份。已存的課表還在。
        </Text>
        <PrimaryButton label="排課表" onPress={() => router.push({ pathname: "/schedule" })} />
        <BorderButton label="動作庫" onPress={() => router.push({ pathname: "/movements" })} />
        <BorderButton label="健身房" onPress={() => router.push({ pathname: "/gyms" })} />
        <BorderButton label="已存課表" onPress={() => router.push({ pathname: "/plans" })} />
      </Screen>
    );
  }

  return (
    <Screen testID="app-ready">
      <Text role="largeTitle">課表</Text>
      <Text role="body" tone="secondary">
        這週練的是種類。進場再選動作。
      </Text>
      {currentGym ? (
        <Text role="body" tone="secondary">
          這次在 {currentGym}
        </Text>
      ) : null}
      {state.plan.week.days.map((dayPlan) => (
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
      <BorderButton label="重新排課" onPress={() => router.push({ pathname: "/schedule" })} />
      <BorderButton label="動作庫" onPress={() => router.push({ pathname: "/movements" })} />
      <BorderButton label="健身房" onPress={() => router.push({ pathname: "/gyms" })} />
      <BorderButton label="已存課表" onPress={() => router.push({ pathname: "/plans" })} />
    </Screen>
  );
}
