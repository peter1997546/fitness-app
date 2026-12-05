import { useState } from "react";
import type { CategoryId, GymId } from "../domain/program";
import { useTraining } from "../state/training";
import { Field } from "./field";
import { PrimaryButton } from "./screen";
import { Stack } from "./stack";
import { Text } from "./text";

export function AddMovement({ categoryId, gymId }: { categoryId: CategoryId; gymId: GymId | null }) {
  const { addMovement } = useTraining();
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  function submit() {
    const result = addMovement({ categoryId, name, gymId });
    if (!result.ok) {
      if (result.reason === "empty_name") setMessage("請輸入動作名稱");
      else if (result.reason === "name_too_long") setMessage("名稱太長");
      return;
    }
    setName("");
    setMessage(null);
  }

  return (
    <Stack gap="sm">
      <Field value={name} onChangeText={setName} onSubmitEditing={submit} placeholder="請輸入動作名稱" />
      {message ? <Text role="body">{message}</Text> : null}
      <PrimaryButton label="加入" onPress={submit} />
    </Stack>
  );
}
