import { router } from "expo-router";
import { present } from "../domain/present";
import type { AppState } from "../domain/session";
import { useTraining } from "../state/training";
import { PeerCell, PeerRow } from "../ui/peer";
import { BorderButton, PrimaryButton, Screen } from "../ui/screen";
import { Surface } from "../ui/surface";
import { Text } from "../ui/text";

function gymName(state: AppState): string | null {
  if (!state.currentGymId) return null;
  const gym = state.gyms.find((item) => item.id === state.currentGymId);
  return present(gym, "gym").name;
}

export default function Home() {
  const { state } = useTraining();
  const currentGym = gymName(state);
  if (!state.plan) {
    return (
      <Screen testID="app-ready">
        <Text role="largeTitle">課表</Text>
        <Text role="body" tone="secondary">
          自己排這週要練的種類。進場再選動作。
        </Text>
        <PrimaryButton
          label="排課表"
          onPress={() => {
            router.push({ pathname: "/manual" });
          }}
        />
        <BorderButton
          label="載入六日課表"
          testID="load-six-day"
          onPress={() => {
            router.push({ pathname: "/manual", params: { load: "six" } });
          }}
        />
        <PeerRow>
          <PeerCell>
            <BorderButton
              label="動作庫"
              onPress={() => {
                router.push({ pathname: "/movements" });
              }}
            />
          </PeerCell>
          <PeerCell>
            <BorderButton
              label="健身房"
              onPress={() => {
                router.push({ pathname: "/gyms" });
              }}
            />
          </PeerCell>
          <PeerCell>
            <BorderButton
              label="已存課表"
              onPress={() => {
                router.push({ pathname: "/plans" });
              }}
            />
          </PeerCell>
        </PeerRow>
        <BorderButton
          label="讀入 RP 備份"
          onPress={() => {
            router.push({ pathname: "/import-rp" });
          }}
        />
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
      <PeerRow>
        {state.plan.week.days.map((dayPlan, index) => (
          <PeerCell key={dayPlan.id}>
            <Surface>
              <Text role="title">{`第${String(index + 1)}天\n${dayPlan.label}`}</Text>
              <Text role="caption" tone="secondary">
                {dayPlan.blocks.length} 個種類
              </Text>
              <PrimaryButton
                label="開始"
                testID={`day-link-${dayPlan.id}`}
                onPress={() => {
                  router.push({
                    pathname: "/day/[dayId]",
                    params: { dayId: dayPlan.id },
                  });
                }}
              />
            </Surface>
          </PeerCell>
        ))}
      </PeerRow>
      <BorderButton
        label="調整課表"
        onPress={() => {
          router.push({ pathname: "/manual" });
        }}
      />
      <BorderButton
        label="載入六日課表"
        testID="load-six-day"
        onPress={() => {
          router.push({ pathname: "/manual", params: { load: "six" } });
        }}
      />
      <PeerRow>
        <PeerCell>
          <BorderButton
            label="動作庫"
            onPress={() => {
              router.push({ pathname: "/movements" });
            }}
          />
        </PeerCell>
        <PeerCell>
          <BorderButton
            label="健身房"
            onPress={() => {
              router.push({ pathname: "/gyms" });
            }}
          />
        </PeerCell>
        <PeerCell>
          <BorderButton
            label="已存課表"
            onPress={() => {
              router.push({ pathname: "/plans" });
            }}
          />
        </PeerCell>
      </PeerRow>
      <BorderButton
        label="讀入 RP 備份"
        onPress={() => {
          router.push({ pathname: "/import-rp" });
        }}
      />
    </Screen>
  );
}
