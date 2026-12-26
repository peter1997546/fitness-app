import { router, useLocalSearchParams } from "expo-router";
import {
  category,
  categoryLabel,
  isDayId,
  type DayId,
} from "../../domain/program";
import { formatReps, formatRir } from "../../domain/format";
import { present } from "../../domain/present";
import { useTraining } from "../../state/training";
import { blockControlKey } from "../../ui/block-control";
import { PeerCell, PeerRow } from "../../ui/peer";
import { Screen } from "../../ui/screen";
import { Surface } from "../../ui/surface";
import { Text } from "../../ui/text";

export default function DayScreen() {
  const params = useLocalSearchParams<{ dayId?: string | string[] }>();
  const rawDay = one(params.dayId);
  const dayId = isDayId(rawDay) ? rawDay : null;
  const { program, state } = useTraining();
  const resolved = resolveDay(state.plan, dayId);
  if (!resolved) {
    return (
      <Screen back>
        <Text role="largeTitle">找不到這一天</Text>
      </Screen>
    );
  }
  const { dayPlan, dayIndex } = resolved;

  const gymName = currentGymName(state);
  const rows = dayRows(program, dayPlan);

  return (
    <Screen back>
      <Text role="largeTitle">{`第${String(dayIndex + 1)}天\n${dayPlan.label}`}</Text>
      {gymName ? (
        <Text role="body" tone="secondary">
          這次在 {gymName}
        </Text>
      ) : null}
      <PeerRow>
        {rows.map(({ block, found }, index) => (
          <DayBlockCard
            key={block.id}
            dayId={resolved.dayId}
            blocks={dayPlan.blocks}
            block={block}
            found={found}
            index={index}
          />
        ))}
      </PeerRow>
    </Screen>
  );
}

function resolveDay(
  plan: ReturnType<typeof useTraining>["state"]["plan"],
  dayId: DayId | null,
) {
  if (!dayId || !plan) return null;
  const dayIndex = plan.week.days.findIndex((item) => item.id === dayId);
  const dayPlan = dayIndex >= 0 ? plan.week.days[dayIndex] : null;
  if (!dayPlan) return null;
  return { dayPlan, dayIndex, dayId };
}

function currentGymName(
  state: ReturnType<typeof useTraining>["state"],
): string | null {
  if (!state.currentGymId) return null;
  const gym = state.gyms.find((item) => item.id === state.currentGymId);
  return present(gym, "gym").name;
}

function dayRows(
  program: ReturnType<typeof useTraining>["program"],
  dayPlan: NonNullable<
    ReturnType<typeof useTraining>["state"]["plan"]
  >["week"]["days"][number],
) {
  return dayPlan.blocks.flatMap((block) => {
    const found = category(program, { categoryId: block.categoryId });
    return [{ block, found: present(found, "category") }];
  });
}

function DayBlockCard({
  dayId,
  blocks,
  block,
  found,
  index,
}: {
  dayId: DayId;
  blocks: readonly ReturnType<typeof dayRows>[number]["block"][];
  block: ReturnType<typeof dayRows>[number]["block"];
  found: ReturnType<typeof dayRows>[number]["found"];
  index: number;
}) {
  const { program } = useTraining();
  const controlKey = blockControlKey(blocks, block);
  return (
    <PeerCell>
      <Surface
        testID={`category-${controlKey}`}
        onPress={() => {
          router.push({
            pathname: "/log/[dayId]/[blockId]",
            params: { dayId, blockId: block.id },
          });
        }}
      >
        <Text role="title">{`第${String(index + 1)}個\n${categoryLabel(program, { categoryId: found.id })}`}</Text>
        <Text role="caption" tone="secondary">
          {block.sets} 組 · {formatReps(block.reps)} · {formatRir(found.rir)}
        </Text>
        <Text role="control" tone="accent">
          選動作
        </Text>
      </Surface>
    </PeerCell>
  );
}

function one(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}
