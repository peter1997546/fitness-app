import { useState } from "react";
import type { PlanId } from "../domain/program";
import { useTraining } from "../state/training";
import { Field } from "../ui/field";
import { PeerCell, PeerRow } from "../ui/peer";
import { BorderButton, popRoute, PrimaryButton, Screen } from "../ui/screen";
import { Surface } from "../ui/surface";
import { Text } from "../ui/text";

type PlanStep = { kind: "list" } | { kind: "one"; planId: PlanId };

export default function Plans() {
  const { state, loadPlan, renameSavedPlan, removeSavedPlan } = useTraining();
  const [step, setStep] = useState<PlanStep>({ kind: "list" });
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [renameMessage, setRenameMessage] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmLoad, setConfirmLoad] = useState(false);

  const selected =
    step.kind === "one"
      ? (state.library.find((item) => item.id === step.planId) ?? null)
      : null;

  function onLoad(planId: PlanId, replace: boolean) {
    const result = loadPlan({ planId, replace });
    if (!result.ok) {
      if (result.reason === "unsaved_active") setConfirmLoad(true);
      return;
    }
    popRoute();
  }

  function submitRename(planId: PlanId) {
    const result = renameSavedPlan({ planId, name: renameValue });
    if (!result.ok) {
      if (result.reason === "empty_name") setRenameMessage("請輸入課表名稱");
      else if (result.reason === "needs_overwrite")
        setRenameMessage("已有同名課表");
      return;
    }
    setRenaming(false);
    setRenameMessage(null);
  }

  function openPlan(planId: PlanId) {
    setStep({ kind: "one", planId });
    setRenaming(false);
    setRenameMessage(null);
    setDeleting(false);
    setConfirmLoad(false);
  }

  if (!selected) {
    return (
      <Screen back avoidKeyboard>
        <Text role="largeTitle">已存課表</Text>
        <Text role="body" tone="secondary">
          載入會換成這一份。其他已存課表還在。
        </Text>
        {state.library.length === 0 ? (
          <Text role="body">還沒有已存課表</Text>
        ) : null}
        <PeerRow>
          {state.library.map((entry) => {
            const active = state.plan?.id === entry.id;
            return (
              <PeerCell key={entry.id}>
                <Surface
                  onPress={() => {
                    openPlan(entry.id);
                  }}
                >
                  <Text role="title">{entry.name}</Text>
                  <Text role="caption" tone="secondary">
                    {entry.week.dayCount} 天
                  </Text>
                  {active ? (
                    <Text role="caption" tone="accent">
                      使用中
                    </Text>
                  ) : null}
                </Surface>
              </PeerCell>
            );
          })}
        </PeerRow>
      </Screen>
    );
  }

  const entry = selected;
  const active = state.plan?.id === entry.id;

  return (
    <Screen
      back={() => {
        setStep({ kind: "list" });
      }}
      avoidKeyboard
    >
      <Text role="largeTitle">{entry.name}</Text>
      <Text role="caption" tone="secondary">
        {entry.week.dayCount} 天
      </Text>
      {active ? (
        <Text role="caption" tone="accent">
          使用中
        </Text>
      ) : null}
      {!active && !confirmLoad ? (
        <PrimaryButton
          label="載入"
          onPress={() => {
            onLoad(entry.id, false);
          }}
        />
      ) : null}
      {!active && confirmLoad ? (
        <>
          <Text role="body">目前這份還沒存</Text>
          <PrimaryButton
            label="仍要載入"
            onPress={() => {
              onLoad(entry.id, true);
            }}
          />
          <BorderButton
            label="取消"
            onPress={() => {
              setConfirmLoad(false);
            }}
          />
        </>
      ) : null}
      {renaming ? null : (
        <BorderButton
          label="改名"
          onPress={() => {
            setRenaming(true);
            setRenameValue(entry.name);
            setRenameMessage(null);
            setDeleting(false);
          }}
        />
      )}
      {renaming ? (
        <>
          <Field
            value={renameValue}
            onChangeText={(value) => {
              setRenameValue(value);
              setRenameMessage(null);
            }}
            onSubmitEditing={() => {
              submitRename(entry.id);
            }}
            placeholder="請輸入課表名稱"
          />
          {renameMessage ? <Text role="body">{renameMessage}</Text> : null}
          <PeerRow>
            <PeerCell>
              <PrimaryButton
                label="完成"
                onPress={() => {
                  submitRename(entry.id);
                }}
              />
            </PeerCell>
            <PeerCell>
              <BorderButton
                label="取消"
                onPress={() => {
                  setRenaming(false);
                }}
              />
            </PeerCell>
          </PeerRow>
        </>
      ) : null}
      {deleting ? null : (
        <BorderButton
          label="刪除"
          onPress={() => {
            setDeleting(true);
            setRenaming(false);
          }}
        />
      )}
      {deleting ? (
        <>
          <Text role="body">刪除這個名稱後，紀錄還在。</Text>
          <PrimaryButton
            label="刪除"
            onPress={() => {
              removeSavedPlan({ planId: entry.id });
              setDeleting(false);
              setStep({ kind: "list" });
            }}
          />
          <BorderButton
            label="取消"
            onPress={() => {
              setDeleting(false);
            }}
          />
        </>
      ) : null}
    </Screen>
  );
}
