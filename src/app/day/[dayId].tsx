import { router, useLocalSearchParams } from "expo-router";
import { category, categoryLabel, isDayId } from "../../domain/program";
import { findVisit } from "../../domain/session";
import { formatReps, formatRir } from "../../domain/format";
import { useTraining } from "../../state/training";
import { blockControlKey } from "../../ui/block-control";
import { localToday } from "../../ui/date";
import { PeerCell, PeerRow } from "../../ui/peer";
import { Screen } from "../../ui/screen";
import { Surface } from "../../ui/surface";
import { Text } from "../../ui/text";

export default function DayScreen() {
  const params = useLocalSearchParams<{ dayId?: string | string[] }>();
  const rawDay = one(params.dayId);
  const dayId = isDayId(rawDay) ? rawDay : null;
  const { program, state } = useTraining();
  const days = state.plan?.week.days ?? null;
  const dayIndex = dayId && days ? days.findIndex((item) => item.id === dayId) : -1;
  const dayPlan = days && dayIndex >= 0 ? days[dayIndex] : null;

  if (!dayPlan || !dayId) {
    return (
      <Screen back>
        <Text role="largeTitle">找不到這一天</Text>
      </Screen>
    );
  }

  const visit = findVisit(state, { dayId, today: localToday(new Date()) });
  const gymName = state.currentGymId
    ? (state.gyms.find((item) => item.id === state.currentGymId)?.name ?? null)
    : null;
  const rows = dayPlan.blocks.flatMap((block) => {
    const found = category(program, { categoryId: block.categoryId });
    if (!found) return [];
    return [{ block, found }];
  });

  return (
    <Screen back>
      <Text role="largeTitle">{`第${dayIndex + 1}天\n${dayPlan.label}`}</Text>
      {gymName ? (
        <Text role="body" tone="secondary">
          這次在 {gymName}
        </Text>
      ) : null}
      <PeerRow>
        {rows.map(({ block, found }, index) => {
          const chosenId = visit?.slots.find((item) => item.blockId === block.id)?.movementId ?? null;
          const chosen = chosenId ? state.movements.find((item) => item.id === chosenId) : null;
          const controlKey = blockControlKey(dayPlan.blocks, block);
          return (
            <PeerCell key={block.id}>
              <Surface
                testID={`category-${controlKey}`}
                onPress={() =>
                  router.push({
                    pathname: "/log/[dayId]/[blockId]",
                    params: { dayId, blockId: block.id },
                  })
                }
              >
                <Text role="title">{`第${index + 1}個\n${categoryLabel(program, { categoryId: found.id })}`}</Text>
                <Text role="caption" tone="secondary">
                  {block.sets} 組 · {formatReps(block.reps)} · {formatRir(found.rir)}
                </Text>
                <Text role="control" tone="accent">
                  {chosen ? chosen.name : "選動作"}
                </Text>
              </Surface>
            </PeerCell>
          );
        })}
      </PeerRow>
    </Screen>
  );
}

function one(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}
