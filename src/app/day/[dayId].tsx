import { router, useLocalSearchParams } from "expo-router";
import { Pressable, StyleSheet, Text } from "react-native";
import { categoryLabel, day, isDayId, slot } from "../../domain/program";
import { findVisit } from "../../domain/session";
import { formatReps, formatRir } from "../../domain/format";
import { useTraining } from "../../state/training";
import { localToday } from "../../ui/date";
import { Screen } from "../../ui/screen";
import { theme } from "../../ui/theme";

export default function DayScreen() {
  const params = useLocalSearchParams<{ dayId?: string | string[] }>();
  const rawDay = one(params.dayId);
  const dayId = isDayId(rawDay) ? rawDay : null;
  const { program, state } = useTraining();
  const dayPlan = dayId ? day(program, { weekId: state.weekId, dayId }) : null;

  if (!dayPlan || !dayId) {
    return (
      <Screen back>
        <Text style={styles.title}>找不到這一天</Text>
      </Screen>
    );
  }

  const visit = findVisit(state, { weekId: state.weekId, dayId, today: localToday(new Date()) });

  return (
    <Screen back>
      <Text style={styles.title}>{dayPlan.label}</Text>
      {dayPlan.blocks.map((block) => {
        const programSlot = slot(program, { slotId: block.slotId });
        if (!programSlot) return null;
        const chosenId = visit?.slots.find((item) => item.slotId === block.slotId)?.movementId ?? null;
        const chosen = chosenId ? state.movements.find((item) => item.id === chosenId) : null;
        return (
          <Pressable
            key={block.slotId}
            testID={`slot-${block.slotId}`}
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: "/log/[dayId]/[slotId]",
                params: { dayId, slotId: block.slotId },
              })
            }
            style={styles.row}
          >
            <Text style={styles.rowTitle}>{categoryLabel(program, { categoryId: programSlot.categoryId })}</Text>
            <Text style={styles.muted}>{block.sets} 組</Text>
            <Text style={styles.muted}>{formatReps(programSlot.reps)}</Text>
            <Text style={styles.muted}>{formatRir(programSlot.rir)}</Text>
            <Text style={styles.choice}>{chosen ? chosen.name : "選動作"}</Text>
          </Pressable>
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

const styles = StyleSheet.create({
  title: {
    fontSize: theme.title,
    fontWeight: "700",
    color: theme.ink,
  },
  row: {
    gap: 4,
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 8,
    padding: 16,
  },
  rowTitle: {
    fontSize: theme.setIndex,
    fontWeight: "700",
    color: theme.ink,
  },
  muted: {
    fontSize: 16,
    color: theme.muted,
  },
  choice: {
    fontSize: 18,
    fontWeight: "700",
    color: theme.accent,
  },
});
