import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import type { CategoryId } from "../domain/program";
import { useTraining } from "../state/training";
import { PrimaryButton } from "./screen";
import { theme } from "./theme";

export function AddMovement({ categoryId }: { categoryId: CategoryId }) {
  const { addMovement } = useTraining();
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  function submit() {
    const result = addMovement({ categoryId, name });
    if (!result.ok) {
      if (result.reason === "empty_name") setMessage("請輸入動作名稱");
      else if (result.reason === "name_too_long") setMessage("名稱太長");
      return;
    }
    setName("");
    setMessage(null);
  }

  return (
    <View style={styles.box}>
      <TextInput
        value={name}
        onChangeText={setName}
        onSubmitEditing={submit}
        placeholder="請輸入動作名稱"
        placeholderTextColor={theme.muted}
        style={styles.input}
      />
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <PrimaryButton label="加入" onPress={submit} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: 8,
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
  message: {
    color: theme.ink,
    fontSize: 16,
  },
});
