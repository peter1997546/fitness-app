import { router } from "expo-router";
import { useState } from "react";
import { Pressable } from "react-native";
import { useTraining } from "../../state/training";
import { Choice } from "../../ui/choice";
import { Field } from "../../ui/field";
import { PeerCell, PeerRow } from "../../ui/peer";
import { BorderButton, PrimaryButton, Screen } from "../../ui/screen";
import { Surface } from "../../ui/surface";
import { Text } from "../../ui/text";
import { layout } from "../../ui/tokens";

export default function Gyms() {
  const { state, addGym, setCurrentGym } = useTraining();
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  function submit() {
    const result = addGym({ name });
    if (!result.ok) {
      setMessage(result.reason === "empty_name" ? "請輸入健身房名稱" : "名稱太長");
      return;
    }
    setName("");
    setMessage(null);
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
      <PeerRow>
        {state.gyms.map((gym) => (
          <PeerCell key={gym.id}>
            <Surface>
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
            </Surface>
          </PeerCell>
        ))}
      </PeerRow>
    </Screen>
  );
}
