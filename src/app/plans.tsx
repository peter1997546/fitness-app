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
      setRenameMessage(renameFailure(result.reason));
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
      <PlansList
        library={state.library}
        activeId={state.plan?.id ?? null}
        onOpen={openPlan}
      />
    );
  }

  return (
    <PlanDetail
      entry={selected}
      active={state.plan?.id === selected.id}
      renaming={renaming}
      renameValue={renameValue}
      renameMessage={renameMessage}
      deleting={deleting}
      confirmLoad={confirmLoad}
      onBack={() => {
        setStep({ kind: "list" });
      }}
      onLoad={onLoad}
      onConfirmLoad={() => {
        setConfirmLoad(false);
      }}
      onStartRename={() => {
        setRenaming(true);
        setRenameValue(selected.name);
        setRenameMessage(null);
        setDeleting(false);
      }}
      onRenameValue={(value) => {
        setRenameValue(value);
        setRenameMessage(null);
      }}
      onSubmitRename={() => {
        submitRename(selected.id);
      }}
      onCancelRename={() => {
        setRenaming(false);
      }}
      onStartDelete={() => {
        setDeleting(true);
        setRenaming(false);
      }}
      onConfirmDelete={() => {
        removeSavedPlan({ planId: selected.id });
        setDeleting(false);
        setStep({ kind: "list" });
      }}
      onCancelDelete={() => {
        setDeleting(false);
      }}
    />
  );
}

function renameFailure(reason: string): string | null {
  if (reason === "empty_name") return "請輸入課表名稱";
  if (reason === "needs_overwrite") return "已有同名課表";
  return null;
}

function PlansList({
  library,
  activeId,
  onOpen,
}: {
  library: ReturnType<typeof useTraining>["state"]["library"];
  activeId: PlanId | null;
  onOpen: (planId: PlanId) => void;
}) {
  return (
    <Screen back avoidKeyboard>
      <Text role="largeTitle">已存課表</Text>
      <Text role="body" tone="secondary">
        載入會換成這一份。其他已存課表還在。
      </Text>
      {library.length === 0 ? <Text role="body">還沒有已存課表</Text> : null}
      <PeerRow>
        {library.map((entry) => (
          <PeerCell key={entry.id}>
            <Surface
              onPress={() => {
                onOpen(entry.id);
              }}
            >
              <Text role="title">{entry.name}</Text>
              <Text role="caption" tone="secondary">
                {entry.week.dayCount} 天
              </Text>
              {activeId === entry.id ? (
                <Text role="caption" tone="accent">
                  使用中
                </Text>
              ) : null}
            </Surface>
          </PeerCell>
        ))}
      </PeerRow>
    </Screen>
  );
}

function PlanDetail({
  entry,
  active,
  renaming,
  renameValue,
  renameMessage,
  deleting,
  confirmLoad,
  onBack,
  onLoad,
  onConfirmLoad,
  onStartRename,
  onRenameValue,
  onSubmitRename,
  onCancelRename,
  onStartDelete,
  onConfirmDelete,
  onCancelDelete,
}: {
  entry: ReturnType<typeof useTraining>["state"]["library"][number];
  active: boolean;
  renaming: boolean;
  renameValue: string;
  renameMessage: string | null;
  deleting: boolean;
  confirmLoad: boolean;
  onBack: () => void;
  onLoad: (planId: PlanId, replace: boolean) => void;
  onConfirmLoad: () => void;
  onStartRename: () => void;
  onRenameValue: (value: string) => void;
  onSubmitRename: () => void;
  onCancelRename: () => void;
  onStartDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}) {
  return (
    <Screen back={onBack} avoidKeyboard>
      <Text role="largeTitle">{entry.name}</Text>
      <Text role="caption" tone="secondary">
        {entry.week.dayCount} 天
      </Text>
      {active ? (
        <Text role="caption" tone="accent">
          使用中
        </Text>
      ) : null}
      <LoadControls
        active={active}
        confirmLoad={confirmLoad}
        planId={entry.id}
        onLoad={onLoad}
        onCancel={onConfirmLoad}
      />
      {renaming ? null : <BorderButton label="改名" onPress={onStartRename} />}
      {renaming ? (
        <PlanRename
          renameValue={renameValue}
          renameMessage={renameMessage}
          onRenameValue={onRenameValue}
          onSubmitRename={onSubmitRename}
          onCancelRename={onCancelRename}
        />
      ) : null}
      {deleting ? null : <BorderButton label="刪除" onPress={onStartDelete} />}
      {deleting ? (
        <PlanDelete
          onConfirmDelete={onConfirmDelete}
          onCancelDelete={onCancelDelete}
        />
      ) : null}
    </Screen>
  );
}

function LoadControls({
  active,
  confirmLoad,
  planId,
  onLoad,
  onCancel,
}: {
  active: boolean;
  confirmLoad: boolean;
  planId: PlanId;
  onLoad: (planId: PlanId, replace: boolean) => void;
  onCancel: () => void;
}) {
  if (active) return null;
  if (!confirmLoad) {
    return (
      <PrimaryButton
        label="載入"
        onPress={() => {
          onLoad(planId, false);
        }}
      />
    );
  }
  return (
    <>
      <Text role="body">目前這份還沒存</Text>
      <PrimaryButton
        label="仍要載入"
        onPress={() => {
          onLoad(planId, true);
        }}
      />
      <BorderButton label="取消" onPress={onCancel} />
    </>
  );
}

function PlanRename({
  renameValue,
  renameMessage,
  onRenameValue,
  onSubmitRename,
  onCancelRename,
}: {
  renameValue: string;
  renameMessage: string | null;
  onRenameValue: (value: string) => void;
  onSubmitRename: () => void;
  onCancelRename: () => void;
}) {
  return (
    <>
      <Field
        value={renameValue}
        onChangeText={onRenameValue}
        onSubmitEditing={onSubmitRename}
        placeholder="請輸入課表名稱"
      />
      {renameMessage ? <Text role="body">{renameMessage}</Text> : null}
      <PeerRow>
        <PeerCell>
          <PrimaryButton label="完成" onPress={onSubmitRename} />
        </PeerCell>
        <PeerCell>
          <BorderButton label="取消" onPress={onCancelRename} />
        </PeerCell>
      </PeerRow>
    </>
  );
}

function PlanDelete({
  onConfirmDelete,
  onCancelDelete,
}: {
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}) {
  return (
    <>
      <Text role="body">刪除這個名稱後，紀錄還在。</Text>
      <PrimaryButton label="刪除" onPress={onConfirmDelete} />
      <BorderButton label="取消" onPress={onCancelDelete} />
    </>
  );
}
