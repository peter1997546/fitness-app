import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { movementsForLog } from "../../domain/gym";
import { categoryLabel, isGymId } from "../../domain/program";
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
  const gym = gymId
    ? (state.gyms.find((item) => item.id === gymId) ?? null)
    : null;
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

  function submitRename() {
    const result = renameGym({ gymId: current.id, name: renameValue });
    if (!result.ok) {
      if (result.reason === "empty_name") setRenameMessage("請輸入健身房名稱");
      return;
    }
    setRenaming(false);
    setRenameMessage(null);
  }

  const detailId = step.kind === "detail" ? step.categoryId : null;
  const members = detailId
    ? movementsForLog(state, {
        categoryId: detailId,
        gymId: current.id,
        lastUsedId: null,
      })
    : [];
  const others = detailId
    ? state.movements.filter(
        (item) =>
          item.categoryId === detailId && !item.gymIds.includes(current.id),
      )
    : [];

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
        <>
          {!renaming && !deleting ? (
            <PeerRow>
              <PeerCell>
                <BorderButton
                  label="改名"
                  onPress={() => {
                    setRenaming(true);
                    setRenameValue(current.name);
                    setRenameMessage(null);
                  }}
                />
              </PeerCell>
              <PeerCell>
                <BorderButton
                  label="刪除"
                  onPress={() => {
                    setDeleting(true);
                  }}
                />
              </PeerCell>
            </PeerRow>
          ) : null}
          {renaming ? (
            <>
              <Field
                value={renameValue}
                onChangeText={(value) => {
                  setRenameValue(value);
                  setRenameMessage(null);
                }}
                onSubmitEditing={submitRename}
                placeholder="請輸入健身房名稱"
              />
              {renameMessage ? <Text role="body">{renameMessage}</Text> : null}
              <PeerRow>
                <PeerCell>
                  <PrimaryButton label="完成" onPress={submitRename} />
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
          {deleting ? (
            <>
              <Text role="body">刪除這間健身房後，動作和紀錄都還在。</Text>
              <PrimaryButton
                label="刪除"
                onPress={() => {
                  const result = removeGym({ gymId: current.id });
                  if (result.ok) router.back();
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
          {!renaming && !deleting ? (
            <FillBoard>
              {catalogRegions(program).map((region) => (
                <Surface
                  key={region.id}
                  fill
                  onPress={() => {
                    setStep({ kind: "category", regionId: region.id });
                  }}
                >
                  <Text role="title">{region.label}</Text>
                </Surface>
              ))}
            </FillBoard>
          ) : null}
        </>
      ) : null}
      {step.kind === "category" ? (
        <>
          <Text role="title">{regionLabel(program, step.regionId)}</Text>
          <PeerRow>
            {categoriesIn(program, step.regionId).map((category) => (
              <PeerCell key={category.id}>
                <Surface
                  onPress={() => {
                    setStep({ kind: "detail", categoryId: category.id });
                  }}
                >
                  <Text role="title">{category.label}</Text>
                </Surface>
              </PeerCell>
            ))}
          </PeerRow>
        </>
      ) : null}
      {detailId ? (
        <Stack gap="sm">
          <Text role="title">
            {categoryLabel(program, { categoryId: detailId })}
          </Text>
          {[...members, ...others].map((movement) => {
            const member = movement.gymIds.includes(current.id);
            const index = members.findIndex((item) => item.id === movement.id);
            const showMoves = member && members.length >= 2;
            return (
              <Surface key={movement.id}>
                <Text role="title">{movement.name}</Text>
                <MovementPhotos photoIds={movement.photoIds} />
                <Choice
                  label={member ? "已在這間" : "在這間"}
                  selected={member}
                  onPress={() =>
                    setMembership({
                      movementId: movement.id,
                      gymId: current.id,
                      member: !member,
                    })
                  }
                  accessibilityLabel={member ? "已在這間" : "在這間"}
                />
                {showMoves && index > 0 ? (
                  <BorderButton
                    label="上移"
                    onPress={() =>
                      moveInRank({
                        gymId: current.id,
                        categoryId: detailId,
                        movementId: movement.id,
                        direction: "up",
                      })
                    }
                  />
                ) : null}
                {showMoves && index >= 0 && index < members.length - 1 ? (
                  <BorderButton
                    label="下移"
                    onPress={() =>
                      moveInRank({
                        gymId: current.id,
                        categoryId: detailId,
                        movementId: movement.id,
                        direction: "down",
                      })
                    }
                  />
                ) : null}
              </Surface>
            );
          })}
          <AddMovement categoryId={detailId} gymId={current.id} />
        </Stack>
      ) : null}
    </Screen>
  );
}

function one(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}
