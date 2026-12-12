import type { MovementId } from "../domain/program";
import { useTraining } from "../state/training";
import { Field } from "./field";
import { Stack } from "./stack";
import { Text } from "./text";

export function MovementNote({ movementId }: { movementId: MovementId }) {
  const { state, setMovementNote } = useTraining();
  const movement = state.movements.find((item) => item.id === movementId);
  if (!movement) return null;
  return (
    <Stack gap="xs">
      <Text role="caption">備註</Text>
      <Field
        testID="movement-note"
        value={movement.note}
        onChangeText={(note) => setMovementNote({ movementId, note })}
        placeholder="請輸入備註"
        multiline
      />
    </Stack>
  );
}
