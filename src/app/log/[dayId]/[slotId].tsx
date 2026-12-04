import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { formatWeight, type PositionalSet } from "../../../domain/entry";
import { formatReps, formatRest, formatRir } from "../../../domain/format";
import { categoryLabel, day, isDayId, isSlotId, slot, type VisitId } from "../../../domain/program";
import { lastMovementForSlot, peakBefore } from "../../../domain/session";
import { useTraining } from "../../../state/training";
import { AddMovement } from "../../../ui/add-movement";
import { localToday } from "../../../ui/date";
import { BorderButton, PrimaryButton, Screen } from "../../../ui/screen";
import { theme } from "../../../ui/theme";

export default function LogScreen() {
  const params = useLocalSearchParams<{ dayId?: string | string[]; slotId?: string | string[] }>();
  const rawDay = one(params.dayId);
  const rawSlot = one(params.slotId);
  const dayId = isDayId(rawDay) ? rawDay : null;
  const slotId = isSlotId(rawSlot) ? rawSlot : null;
  const { program, state, openVisit, chooseMovement, editSet, save, clean } = useTraining();
  const dayPlan = dayId ? day(program, { weekId: state.weekId, dayId }) : null;
  const block = dayPlan && slotId ? (dayPlan.blocks.find((item) => item.slotId === slotId) ?? null) : null;
  const programSlot = slotId ? slot(program, { slotId }) : null;
  const today = localToday(new Date());
  const routeKey = `${state.weekId}:${rawDay}:${rawSlot}:${today}`;
  const [route, setRoute] = useState(routeKey);
  const [activeVisit, setActiveVisit] = useState<VisitId | null>(null);
  const [picking, setPicking] = useState(true);

  if (route !== routeKey) {
    setRoute(routeKey);
    setActiveVisit(null);
    setPicking(true);
  }

  useEffect(() => {
    if (!dayId || !dayPlan || !block) return;
    const now = new Date();
    const result = openVisit({ dayId, today, now: now.toISOString() });
    if (!result.ok) return;
    setActiveVisit(result.visitId);
    const opened = result.state.visits.find((item) => item.id === result.visitId);
    const log = opened?.slots.find((item) => item.slotId === block.slotId);
    setPicking(log?.movementId == null);
  }, [block, dayId, dayPlan, openVisit, today]);

  if (!dayPlan || !dayId) {
    return (
      <Screen back>
        <Text style={styles.title}>找不到這一天</Text>
      </Screen>
    );
  }
  if (!block || !programSlot) {
    return (
      <Screen back>
        <Text style={styles.title}>找不到這個槽位</Text>
      </Screen>
    );
  }

  const visit = activeVisit ? (state.visits.find((item) => item.id === activeVisit) ?? null) : null;
  const log = visit?.slots.find((item) => item.slotId === programSlot.id) ?? null;
  if (!visit || !log) return <Screen back avoidKeyboard />;

  const movement = log.movementId ? (state.movements.find((item) => item.id === log.movementId) ?? null) : null;
  const showList = picking || !movement;

  if (showList || !movement) {
    const inCategory = state.movements.filter((item) => item.categoryId === programSlot.categoryId);
    const lastUsed = lastMovementForSlot(state, { slotId: programSlot.id, excludingVisitId: visit.id });
    const choices = [
      ...inCategory.filter((item) => item.id === lastUsed),
      ...inCategory.filter((item) => item.id !== lastUsed),
    ];
    return (
      <Screen back avoidKeyboard>
        <Text style={styles.title}>選動作</Text>
        <Text style={styles.muted}>{categoryLabel(program, { categoryId: programSlot.categoryId })}</Text>
        {choices.length === 0 ? <Text style={styles.body}>這種類還沒有動作</Text> : null}
        {choices.map((item) => (
          <Pressable
            key={item.id}
            testID={`movement-${item.id}`}
            accessibilityRole="button"
            onPress={() => {
              chooseMovement({ visitId: visit.id, slotId: programSlot.id, movementId: item.id });
              setPicking(false);
            }}
            style={styles.choice}
          >
            <Text style={styles.choiceName}>{item.name}</Text>
            {item.bias === "shifted" ? <Text style={styles.muted}>偏差</Text> : null}
            {item.id === lastUsed ? <Text style={styles.used}>上次使用</Text> : null}
          </Pressable>
        ))}
        <AddMovement categoryId={programSlot.categoryId} />
      </Screen>
    );
  }

  const peak = peakBefore(state, { movementId: movement.id, excludingVisitId: visit.id });

  return (
    <Screen back avoidKeyboard>
      <Text style={styles.title}>{movement.name}</Text>
      <Text style={styles.muted}>{categoryLabel(program, { categoryId: movement.categoryId })}</Text>
      <Text style={styles.body}>
        {formatReps(programSlot.reps)} {formatRir(programSlot.rir)} {formatRest(programSlot.restSec)}
      </Text>
      <BorderButton label="換動作" onPress={() => setPicking(true)} />
      {log.rows.map((row, index) => (
        <View key={index} style={styles.set}>
          <Text style={styles.setIndex}>第{index + 1}組</Text>
          <Text testID={`set-history-${index}`} style={styles.muted}>
            {historyLine(peak, index)}
          </Text>
          <Text style={styles.field}>重量</Text>
          <TextInput
            testID={`set-weight-${index}`}
            value={row.weight}
            onChangeText={(weight) =>
              editSet({ visitId: visit.id, slotId: programSlot.id, index, weight, reps: row.reps })
            }
            keyboardType="decimal-pad"
            inputMode="decimal"
            style={styles.input}
          />
          <Text style={styles.field}>次數</Text>
          <TextInput
            testID={`set-reps-${index}`}
            value={row.reps}
            onChangeText={(reps) =>
              editSet({ visitId: visit.id, slotId: programSlot.id, index, weight: row.weight, reps })
            }
            keyboardType="number-pad"
            inputMode="numeric"
            style={styles.input}
          />
        </View>
      ))}
      <PrimaryButton testID="save-log" label={clean ? "已儲存" : "儲存"} onPress={() => void save()} />
    </Screen>
  );
}

function historyLine(peak: readonly PositionalSet[], index: number): string {
  const found = peak.find((item) => item.index === index);
  if (!found) return "上次沒有";
  return `上次 ${formatWeight(found.weight)} kg × ${found.reps}`;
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
  muted: {
    fontSize: 16,
    color: theme.muted,
  },
  body: {
    fontSize: 16,
    color: theme.ink,
  },
  choice: {
    gap: 4,
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 8,
    padding: 16,
  },
  choiceName: {
    fontSize: theme.setIndex,
    fontWeight: "700",
    color: theme.ink,
  },
  used: {
    fontSize: 16,
    fontWeight: "700",
    color: theme.accent,
  },
  set: {
    gap: 8,
  },
  setIndex: {
    fontSize: theme.setIndex,
    fontWeight: "700",
    color: theme.ink,
  },
  field: {
    fontSize: 16,
    color: theme.ink,
  },
  input: {
    minHeight: theme.button,
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: theme.input,
    color: theme.ink,
    backgroundColor: theme.background,
  },
});
