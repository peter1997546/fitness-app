import { router } from "expo-router";
import { useState } from "react";
import type { PlanId } from "../domain/program";
import { useTraining } from "../state/training";
import { Field } from "../ui/field";
import { BorderButton, PrimaryButton, Screen } from "../ui/screen";
import { Surface } from "../ui/surface";
import { Text } from "../ui/text";

export default function Plans() {
  const { state, loadPlan, renameSavedPlan, removeSavedPlan } = useTraining();
  const [renaming, setRenaming] = useState<PlanId | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameMessage, setRenameMessage] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<PlanId | null>(null);
  const [confirmLoad, setConfirmLoad] = useState<PlanId | null>(null);

  function onLoad(planId: PlanId, replace: boolean) {
    const result = loadPlan({ planId, replace });
    if (!result.ok) {
      if (result.reason === "unsaved_active") setConfirmLoad(planId);
      return;
    }
    router.replace("/");
  }

  function submitRename(planId: PlanId) {
    const result = renameSavedPlan({ planId, name: renameValue });
    if (!result.ok) {
      if (result.reason === "empty_name") setRenameMessage("請輸入課表名稱");
      else if (result.reason === "name_too_long") setRenameMessage("名稱太長");
      else if (result.reason === "needs_overwrite") setRenameMessage("已有同名課表");
      return;
    }
    setRenaming(null);
    setRenameMessage(null);
  }

  return (
    <Screen back avoidKeyboard>
      <Text role="largeTitle">已存課表</Text>
      <Text role="body" tone="secondary">
        載入會換成這一份。其他已存課表還在。
      </Text>
      {state.library.length === 0 ? <Text role="body">還沒有已存課表</Text> : null}
      {state.library.map((entry) => {
        const active = state.plan?.id === entry.id;
        const open = renaming === entry.id;
        const confirming = deleting === entry.id;
        const confirmingLoad = confirmLoad === entry.id;
        return (
          <Surface key={entry.id}>
            <Text role="title">{entry.name}</Text>
            <Text role="caption" tone="secondary">
              {entry.week.dayCount} 天
            </Text>
            {active ? (
              <Text role="caption" tone="accent">
                使用中
              </Text>
            ) : null}
            {!active && !confirmingLoad ? (
              <PrimaryButton label="載入" onPress={() => onLoad(entry.id, false)} />
            ) : null}
            {!active && confirmingLoad ? (
              <>
                <Text role="body">目前這份還沒存</Text>
                <PrimaryButton label="仍要載入" onPress={() => onLoad(entry.id, true)} />
                <BorderButton label="取消" onPress={() => setConfirmLoad(null)} />
              </>
            ) : null}
            {open ? null : (
              <BorderButton
                label="改名"
                onPress={() => {
                  setRenaming(entry.id);
                  setRenameValue(entry.name);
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
                onSubmitEditing={() => submitRename(entry.id)}
                placeholder="請輸入課表名稱"
              />
            ) : null}
            {open && renameMessage ? <Text role="body">{renameMessage}</Text> : null}
            {confirming ? null : (
              <BorderButton
                label="刪除"
                onPress={() => {
                  setDeleting(entry.id);
                  setRenaming(null);
                }}
              />
            )}
            {confirming ? (
              <>
                <Text role="body">刪除這個名稱後，紀錄還在。</Text>
                <PrimaryButton
                  label="刪除"
                  onPress={() => {
                    removeSavedPlan({ planId: entry.id });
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
