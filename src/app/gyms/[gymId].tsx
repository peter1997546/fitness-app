import { useLocalSearchParams } from "expo-router";
import { movementsForLog } from "../../domain/gym";
import { isGymId } from "../../domain/program";
import { useTraining } from "../../state/training";
import { AddMovement } from "../../ui/add-movement";
import { Choice } from "../../ui/choice";
import { BorderButton, Screen } from "../../ui/screen";
import { Stack } from "../../ui/stack";
import { Surface } from "../../ui/surface";
import { Text } from "../../ui/text";

export default function GymScreen() {
  const params = useLocalSearchParams<{ gymId?: string | string[] }>();
  const rawId = one(params.gymId);
  const gymId = isGymId(rawId) ? rawId : null;
  const { program, state, setMembership, moveInRank } = useTraining();
  const gym = gymId ? (state.gyms.find((item) => item.id === gymId) ?? null) : null;

  if (!gym) {
    return (
      <Screen back>
        <Text role="largeTitle">找不到這間健身房</Text>
      </Screen>
    );
  }

  return (
    <Screen back avoidKeyboard>
      <Text role="largeTitle">{gym.name}</Text>
      {program.categories.map((category) => {
        const members = movementsForLog(state, {
          categoryId: category.id,
          gymId: gym.id,
          lastUsedId: null,
        });
        const others = state.movements.filter(
          (item) => item.categoryId === category.id && !item.gymIds.includes(gym.id),
        );
        const rows = [...members, ...others];
        return (
          <Stack key={category.id} gap="sm">
            <Text role="title">{category.label}</Text>
            {rows.map((movement) => {
              const member = movement.gymIds.includes(gym.id);
              const index = members.findIndex((item) => item.id === movement.id);
              const showMoves = member && members.length >= 2;
              return (
                <Surface key={movement.id}>
                  <Text role="title">{movement.name}</Text>
                  <Choice
                    label={member ? "已在這間" : "在這間"}
                    selected={member}
                    onPress={() => setMembership({ movementId: movement.id, gymId: gym.id, member: !member })}
                    accessibilityLabel={member ? "已在這間" : "在這間"}
                  />
                  {showMoves && index > 0 ? (
                    <BorderButton
                      label="上移"
                      onPress={() =>
                        moveInRank({
                          gymId: gym.id,
                          categoryId: category.id,
                          movementId: movement.id,
                          direction: "up",
                        })
                      }
                    />
                  ) : null}
                  {showMoves && index >= 0 && index < members.length - 1 ? (
                    <BorderButton
                      label="下移"
                      onPress={() =>
                        moveInRank({
                          gymId: gym.id,
                          categoryId: category.id,
                          movementId: movement.id,
                          direction: "down",
                        })
                      }
                    />
                  ) : null}
                </Surface>
              );
            })}
            <AddMovement categoryId={category.id} gymId={gym.id} />
          </Stack>
        );
      })}
    </Screen>
  );
}

function one(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}
