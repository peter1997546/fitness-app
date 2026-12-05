import { router } from "expo-router";
import { useState } from "react";
import { Pressable } from "react-native";
import type { GymId } from "../../domain/program";
import { useTraining } from "../../state/training";
import { Choice } from "../../ui/choice";
import { Field } from "../../ui/field";
import { BorderButton, PrimaryButton, Screen } from "../../ui/screen";
import { Surface } from "../../ui/surface";
import { Text } from "../../ui/text";
import { layout } from "../../ui/tokens";

export default function Gyms() {
  const { state, addGym, renameGym, removeGym, setCurrentGym } = useTraining();
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<GymId | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameMessage, setRenameMessage] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<GymId | null>(null);

  function submit() {
    const result = addGym({ name });
    if (!result.ok) {
      setMessage(result.reason === "empty_name" ? "請輸入健身房名稱" : "名稱太長");
      return;
    }
    setName("");
    setMessage(null);
  }

  function submitRename(gymId: GymId) {
    const result = renameGym({ gymId, name: renameValue });
    if (!result.ok) {
      if (result.reason === "empty_name") setRenameMessage("請輸入健身房名稱");
      else if (result.reason === "name_too_long") setRenameMessage("名稱太長");
      return;
    }
    setRenaming(null);
    setRenameMessage(null);
  }

  return (
    <Screen back avoidKeyboard>
      <Text role="largeTitle">健身房</Text>
      {state.gyms.length === 0 ? <Text role="body">還沒有健身房</Text> : null}
      <Field
        value={name}
        onChangeText={(value) => {
          setName(value);
          setMessage(null);
        }}
        onSubmitEditing={submit}
        placeholder="請輸入健身房名稱"
      />
      {message ? <Text role="body">{message}</Text> : null}
      <PrimaryButton label="新增" onPress={submit} />
      {state.currentGymId ? (
        <BorderButton label="不限健身房" onPress={() => setCurrentGym({ gymId: null })} />
      ) : null}
      {state.gyms.map((gym) => {
        const open = renaming === gym.id;
        const confirming = deleting === gym.id;
        return (
          <Surface key={gym.id}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: "/gyms/[gymId]", params: { gymId: gym.id } })}
              style={{ minHeight: layout.minTouch, justifyContent: "center" }}
            >
              <Text role="title">{gym.name}</Text>
            </Pressable>
            <Choice
              label="使用這間"
              selected={state.currentGymId === gym.id}
              onPress={() => setCurrentGym({ gymId: gym.id })}
              accessibilityLabel="使用這間"
            />
            {open ? null : (
              <BorderButton
                label="改名"
                onPress={() => {
                  setRenaming(gym.id);
                  setRenameValue(gym.name);
                  setRenameMessage(null);
                  setDeleting(null);
                }}
              />
            )}
            {open ? (
              <Field
                value={renameValue}
                onChangeText={(value) => {
                  setRenameValue(value);
                  setRenameMessage(null);
                }}
                onSubmitEditing={() => submitRename(gym.id)}
                placeholder="請輸入健身房名稱"
              />
            ) : null}
            {open && renameMessage ? <Text role="body">{renameMessage}</Text> : null}
            {confirming ? null : (
              <BorderButton
                label="刪除"
                onPress={() => {
                  setDeleting(gym.id);
                  setRenaming(null);
                }}
              />
            )}
            {confirming ? (
              <>
                <Text role="body">刪除這間健身房後，動作和紀錄都還在。</Text>
                <PrimaryButton
                  label="刪除"
                  onPress={() => {
                    removeGym({ gymId: gym.id });
                    setDeleting(null);
                  }}
                />
                <BorderButton label="取消" onPress={() => setDeleting(null)} />
              </>
            ) : null}
          </Surface>
        );
      })}
    </Screen>
  );
}
