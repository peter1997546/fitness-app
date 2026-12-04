import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { formatPeak } from "../domain/format";
import type { MovementId } from "../domain/program";
import { movementProgress } from "../domain/session";
import { useTraining } from "../state/training";
import { AddMovement } from "../ui/add-movement";
import { BorderButton, Screen } from "../ui/screen";
import { theme } from "../ui/theme";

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
      <Text style={styles.title}>動作庫</Text>
      {program.categories.map((category) => {
        const movements = state.movements.filter((item) => item.categoryId === category.id);
        return (
          <View key={category.id} style={styles.group}>
            <Text style={styles.groupTitle}>{category.label}</Text>
            {movements.map((movement) => {
              const progress = movementProgress(state, movement.id);
              return (
                <View key={movement.id} style={styles.card}>
                  <Text style={styles.name}>{movement.name}</Text>
                  {movement.bias === "shifted" ? <Text style={styles.muted}>偏差</Text> : null}
                  <Text style={styles.body}>{progress ? formatPeak(progress.sets) : "尚無紀錄"}</Text>
                  {progress ? <Text style={styles.muted}>{progress.trainingDate}</Text> : null}
                  <BorderButton label="移除" onPress={() => onRemove(movement.id)} />
                  {blocked === movement.id ? <Text style={styles.body}>已有紀錄，不能移除</Text> : null}
                </View>
              );
            })}
            <AddMovement categoryId={category.id} />
          </View>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: theme.title,
    fontWeight: "700",
    color: theme.ink,
  },
  group: {
    gap: 12,
  },
  groupTitle: {
    fontSize: theme.setIndex,
    fontWeight: "700",
    color: theme.ink,
  },
  card: {
    gap: 8,
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 8,
    padding: 16,
  },
  name: {
    fontSize: 18,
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
});
