import { router } from "expo-router";
import { useState } from "react";
import { formatPeak } from "../../domain/format";
import type { MovementId } from "../../domain/program";
import { movementProgress, type Movement } from "../../domain/session";
import { useTraining } from "../../state/training";
import { AddMovement } from "../../ui/add-movement";
import { BorderButton, Screen } from "../../ui/screen";
import { Stack } from "../../ui/stack";
import { Surface } from "../../ui/surface";
import { Text } from "../../ui/text";

export default function Movements() {
  const { program, state, removeMovement } = useTraining();
  const [blocked, setBlocked] = useState<MovementId | null>(null);

  function onRemove(movementId: MovementId) {
    const result = removeMovement({ movementId });
    if (!result.ok && result.reason === "logged") {
      setBlocked(movementId);
      return;
    }
    setBlocked(null);
  }

  return (
    <Screen back>
      <Text role="largeTitle">動作庫</Text>
      {program.categories.map((category) => {
        const movements = state.movements.filter((item) => item.categoryId === category.id);
        return (
          <Stack key={category.id} gap="sm">
            <Text role="title">{category.label}</Text>
            {movements.map((movement) => {
              const progress = movementProgress(state, movement.id);
              return (
                <Surface key={movement.id}>
                  <Text role="title">{movement.name}</Text>
                  <Text role="caption" tone="secondary">
                    {gymCaption(movement, state.gyms)}
                  </Text>
                  {movement.bias === "shifted" ? (
                    <Text role="caption" tone="secondary">
                      偏差
                    </Text>
                  ) : null}
                  <Text role="body">{progress ? formatPeak(progress.sets) : "尚無紀錄"}</Text>
                  {progress ? (
                    <Text role="caption" tone="secondary">
                      {progress.trainingDate}
                    </Text>
                  ) : null}
                  <BorderButton
                    label="編輯"
                    onPress={() =>
                      router.push({ pathname: "/movements/[movementId]", params: { movementId: movement.id } })
                    }
                  />
                  <BorderButton label="移除" onPress={() => onRemove(movement.id)} />
                  {blocked === movement.id ? <Text role="body">已有紀錄，不能移除</Text> : null}
                </Surface>
              );
            })}
            <AddMovement categoryId={category.id} gymId={null} />
          </Stack>
        );
      })}
    </Screen>
  );
}

function gymCaption(movement: Movement, gyms: MovementListGyms): string {
  const names = movement.gymIds.flatMap((id) => {
    const name = gyms.find((gym) => gym.id === id)?.name;
    return name ? [name] : [];
  });
  if (names.length === 0) return "未標健身房";
  return names.join("、");
}

type MovementListGyms = readonly { id: Movement["gymIds"][number]; name: string }[];
