import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { movementsForLog } from "../../domain/gym";
import {
  categoryLabel,
  isGymId,
  type CategoryId,
  type GymId,
} from "../../domain/program";
import { useTraining } from "../../state/training";
import { AddMovement } from "../../ui/add-movement";
import {
  catalogRegions,
  categoriesIn,
  regionLabel,
  retreatCatalog,
  type CatalogStep,
} from "../../ui/catalog";
import { Choice } from "../../ui/choice";
import { MovementPhotos } from "../../ui/movement-photos";
import { Field } from "../../ui/field";
import { FillBoard, PeerCell, PeerRow } from "../../ui/peer";
import { BorderButton, PrimaryButton, Screen } from "../../ui/screen";
import { Stack } from "../../ui/stack";
import { Surface } from "../../ui/surface";
import { Text } from "../../ui/text";

export default function GymScreen() {
  const params = useLocalSearchParams<{ gymId?: string | string[] }>();
  const rawId = one(params.gymId);
  const gymId = isGymId(rawId) ? rawId : null;
  const { program, state, setMembership, moveInRank, renameGym, removeGym } =
    useTraining();
  const gym = gymById(state, gymId);
  const [step, setStep] = useState<CatalogStep>({ kind: "region" });
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [renameMessage, setRenameMessage] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [seenGym, setSeenGym] = useState(rawId);
  if (seenGym !== rawId) {
    setSeenGym(rawId);
    setStep({ kind: "region" });
    setRenaming(false);
    setDeleting(false);
    setRenameMessage(null);
  }

  if (!gym) {
    return (
      <Screen back>
        <Text role="largeTitle">找不到這間健身房</Text>
      </Screen>
    );
  }

  const current = gym;
  const prior = retreatCatalog(step, program);
  const detailId = step.kind === "detail" ? step.categoryId : null;

  function submitRename() {
    const result = renameGym({ gymId: current.id, name: renameValue });
    if (!result.ok) {
      if (result.reason === "empty_name") setRenameMessage("請輸入健身房名稱");
      return;
    }
    setRenaming(false);
    setRenameMessage(null);
  }

  return (
    <Screen
      back={
        prior
          ? () => {
              setStep(prior);
            }
          : true
      }
      avoidKeyboard
    >
      <Text role="largeTitle">{current.name}</Text>
      {step.kind === "region" ? (
        <GymRegion
          program={program}
          renaming={renaming}
          deleting={deleting}
          renameValue={renameValue}
          renameMessage={renameMessage}
          onRenameStart={() => {
            setRenaming(true);
            setRenameValue(current.name);
            setRenameMessage(null);
          }}
          onDeleteStart={() => {
            setDeleting(true);
          }}
          onRenameValue={(value) => {
            setRenameValue(value);
            setRenameMessage(null);
          }}
          onSubmitRename={submitRename}
          onCancelRename={() => {
            setRenaming(false);
          }}
          onConfirmDelete={() => {
            const result = removeGym({ gymId: current.id });
            if (result.ok) router.back();
          }}
          onCancelDelete={() => {
            setDeleting(false);
          }}
          onPickRegion={(regionId) => {
            setStep({ kind: "category", regionId });
          }}
        />
      ) : null}
      {step.kind === "category" ? (
        <GymCategory
          program={program}
          regionId={step.regionId}
          onPick={(categoryId) => {
            setStep({ kind: "detail", categoryId });
          }}
        />
      ) : null}
      {detailId ? (
        <GymDetail
          gymId={current.id}
          detailId={detailId}
          setMembership={setMembership}
          moveInRank={moveInRank}
        />
      ) : null}
    </Screen>
  );
}

function gymById(
  state: ReturnType<typeof useTraining>["state"],
  gymId: GymId | null,
) {
  if (!gymId) return null;
  return state.gyms.find((item) => item.id === gymId) ?? null;
}

function GymRegion({
  program,
  renaming,
  deleting,
  renameValue,
  renameMessage,
  onRenameStart,
  onDeleteStart,
  onRenameValue,
  onSubmitRename,
  onCancelRename,
  onConfirmDelete,
  onCancelDelete,
  onPickRegion,
}: {
  program: ReturnType<typeof useTraining>["program"];
  renaming: boolean;
  deleting: boolean;
  renameValue: string;
  renameMessage: string | null;
  onRenameStart: () => void;
  onDeleteStart: () => void;
  onRenameValue: (value: string) => void;
  onSubmitRename: () => void;
  onCancelRename: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  onPickRegion: (regionId: Parameters<typeof regionLabel>[1]) => void;
}) {
  const idle = !renaming && !deleting;
  return (
    <>
      {idle ? (
        <PeerRow>
          <PeerCell>
            <BorderButton label="改名" onPress={onRenameStart} />
          </PeerCell>
          <PeerCell>
            <BorderButton label="刪除" onPress={onDeleteStart} />
          </PeerCell>
        </PeerRow>
      ) : null}
      {renaming ? (
        <RenameForm
          renameValue={renameValue}
          renameMessage={renameMessage}
          onRenameValue={onRenameValue}
          onSubmitRename={onSubmitRename}
          onCancelRename={onCancelRename}
        />
      ) : null}
      {deleting ? (
        <DeleteConfirm
          onConfirmDelete={onConfirmDelete}
          onCancelDelete={onCancelDelete}
        />
      ) : null}
      {idle ? (
        <FillBoard>
          {catalogRegions(program).map((region) => (
            <Surface
              key={region.id}
              fill
              onPress={() => {
                onPickRegion(region.id);
              }}
            >
              <Text role="title">{region.label}</Text>
            </Surface>
          ))}
        </FillBoard>
      ) : null}
    </>
  );
}

function RenameForm({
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
        placeholder="請輸入健身房名稱"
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

function DeleteConfirm({
  onConfirmDelete,
  onCancelDelete,
}: {
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}) {
  return (
    <>
      <Text role="body">刪除這間健身房後，動作和紀錄都還在。</Text>
      <PrimaryButton label="刪除" onPress={onConfirmDelete} />
      <BorderButton label="取消" onPress={onCancelDelete} />
    </>
  );
}

function GymCategory({
  program,
  regionId,
  onPick,
}: {
  program: ReturnType<typeof useTraining>["program"];
  regionId: Parameters<typeof regionLabel>[1];
  onPick: (categoryId: CategoryId) => void;
}) {
  return (
    <>
      <Text role="title">{regionLabel(program, regionId)}</Text>
      <PeerRow>
        {categoriesIn(program, regionId).map((category) => (
          <PeerCell key={category.id}>
            <Surface
              onPress={() => {
                onPick(category.id);
              }}
            >
              <Text role="title">{category.label}</Text>
            </Surface>
          </PeerCell>
        ))}
      </PeerRow>
    </>
  );
}

function GymDetail({
  gymId,
  detailId,
  setMembership,
  moveInRank,
}: {
  gymId: GymId;
  detailId: CategoryId;
  setMembership: ReturnType<typeof useTraining>["setMembership"];
  moveInRank: ReturnType<typeof useTraining>["moveInRank"];
}) {
  const { program, state } = useTraining();
  const members = movementsForLog(state, {
    categoryId: detailId,
    gymId,
    lastUsedId: null,
  });
  const others = state.movements.filter(
    (item) => item.categoryId === detailId && !item.gymIds.includes(gymId),
  );
  return (
    <Stack gap="sm">
      <Text role="title">
        {categoryLabel(program, { categoryId: detailId })}
      </Text>
      {[...members, ...others].map((movement) => (
        <GymMovementCard
          key={movement.id}
          movement={movement}
          gymId={gymId}
          detailId={detailId}
          members={members}
          setMembership={setMembership}
          moveInRank={moveInRank}
        />
      ))}
      <AddMovement categoryId={detailId} gymId={gymId} />
    </Stack>
  );
}

function GymMovementCard({
  movement,
  gymId,
  detailId,
  members,
  setMembership,
  moveInRank,
}: {
  movement: ReturnType<typeof useTraining>["state"]["movements"][number];
  gymId: GymId;
  detailId: CategoryId;
  members: ReturnType<typeof movementsForLog>;
  setMembership: ReturnType<typeof useTraining>["setMembership"];
  moveInRank: ReturnType<typeof useTraining>["moveInRank"];
}) {
  const member = movement.gymIds.includes(gymId);
  const index = members.findIndex((item) => item.id === movement.id);
  const showMoves = member && members.length >= 2;
  return (
    <Surface>
      <Text role="title">{movement.name}</Text>
      <MovementPhotos photoIds={movement.photoIds} />
      <Choice
        label={member ? "已在這間" : "在這間"}
        selected={member}
        onPress={() =>
          setMembership({
            movementId: movement.id,
            gymId,
            member: !member,
          })
        }
        accessibilityLabel={member ? "已在這間" : "在這間"}
      />
      {showMoves ? (
        <>
          {index > 0 ? (
            <BorderButton
              label="上移"
              testID={`rank-up-${movement.id}`}
              onPress={() =>
                moveInRank({
                  gymId,
                  categoryId: detailId,
                  movementId: movement.id,
                  direction: "up",
                })
              }
            />
          ) : null}
          {index < members.length - 1 ? (
            <BorderButton
              label="下移"
              testID={`rank-down-${movement.id}`}
              onPress={() =>
                moveInRank({
                  gymId,
                  categoryId: detailId,
                  movementId: movement.id,
                  direction: "down",
                })
              }
            />
          ) : null}
        </>
      ) : null}
    </Surface>
  );
}

function one(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}
