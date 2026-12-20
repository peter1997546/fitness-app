import { router } from "expo-router";
import { useState } from "react";
import { formatPeak, formatTrainingDate } from "../../domain/format";
import { movementsForLog } from "../../domain/gym";
import {
  categoryLabel,
  type GymId,
  type MovementId,
} from "../../domain/program";
import { movementProgress, type Movement } from "../../domain/session";
import { useTraining } from "../../state/training";
import { Choice } from "../../ui/choice";
import {
  catalogRegions,
  categoriesIn,
  regionLabel,
  retreatCatalog,
  type CatalogStep,
} from "../../ui/catalog";
import { MovementDraft } from "../../ui/movement-draft";
import { MovementPhotos } from "../../ui/movement-photos";
import { FillBoard, PeerCell, PeerRow } from "../../ui/peer";
import { BorderButton, PrimaryButton, Screen } from "../../ui/screen";
import { Stack } from "../../ui/stack";
import { Surface } from "../../ui/surface";
import { Text } from "../../ui/text";

export default function Movements() {
  const { program, state, removeMovement, moveInRank } = useTraining();
  const [step, setStep] = useState<CatalogStep>({ kind: "region" });
  const [blocked, setBlocked] = useState<MovementId | null>(null);
  const [pickedGymId, setPickedGymId] = useState<GymId | null>(null);

  if (step.kind === "compose") {
    const categoryId = step.categoryId;
    return (
      <MovementDraft
        categoryId={categoryId}
        onCancel={() => {
          setStep({ kind: "detail", categoryId });
        }}
        onDone={() => {
          setStep({ kind: "detail", categoryId });
        }}
      />
    );
  }

  const prior = retreatCatalog(step, program);

  function onRemove(movementId: MovementId) {
    const result = removeMovement({ movementId });
    if (!result.ok && result.reason === "logged") {
      setBlocked(movementId);
      return;
    }
    setBlocked(null);
  }

  const detailId = step.kind === "detail" ? step.categoryId : null;
  const movements = detailId
    ? state.movements.filter((item) => item.categoryId === detailId)
    : [];
  const rankedGym =
    state.gyms.find((gym) => gym.id === pickedGymId) ??
    state.gyms.find((gym) => gym.id === state.currentGymId) ??
    state.gyms[0] ??
    null;
  const members =
    detailId && rankedGym
      ? movementsForLog(state, {
          categoryId: detailId,
          gymId: rankedGym.id,
          lastUsedId: null,
        })
      : [];
  const others =
    detailId && rankedGym
      ? movements.filter((item) => !item.gymIds.includes(rankedGym.id))
      : movements;

  function movementCard(
    movement: Movement,
    rank: { readonly index: number; readonly count: number } | null,
  ) {
    const progress = movementProgress(state, movement.id);
    const showMoves =
      rank !== null &&
      rank.count >= 2 &&
      rankedGym !== null &&
      detailId !== null;
    return (
      <Surface key={movement.id}>
        <Text role="title">{movement.name}</Text>
        <MovementPhotos photoIds={movement.photoIds} />
        <Text role="caption" tone="secondary">
          {gymCaption(movement, state.gyms)}
        </Text>
        {movement.bias === "shifted" ? (
          <Text role="caption" tone="secondary">
            偏差
          </Text>
        ) : null}
        <Text role="body">
          {progress ? formatPeak(progress.sets) : "尚無紀錄"}
        </Text>
        {progress ? (
          <Text role="caption" tone="secondary">
            {formatTrainingDate(progress.trainingDate)}
          </Text>
        ) : null}
        <PeerRow>
          {showMoves && rank.index > 0 ? (
            <PeerCell>
              <BorderButton
                label="上移"
                testID={`rank-up-${movement.id}`}
                onPress={() =>
                  moveInRank({
                    gymId: rankedGym.id,
                    categoryId: detailId,
                    movementId: movement.id,
                    direction: "up",
                  })
                }
              />
            </PeerCell>
          ) : null}
          {showMoves && rank.index < rank.count - 1 ? (
            <PeerCell>
              <BorderButton
                label="下移"
                testID={`rank-down-${movement.id}`}
                onPress={() =>
                  moveInRank({
                    gymId: rankedGym.id,
                    categoryId: detailId,
                    movementId: movement.id,
                    direction: "down",
                  })
                }
              />
            </PeerCell>
          ) : null}
          <PeerCell>
            <BorderButton
              label="編輯"
              onPress={() => {
                router.push({
                  pathname: "/movements/[movementId]",
                  params: { movementId: movement.id },
                });
              }}
            />
          </PeerCell>
          <PeerCell>
            <BorderButton
              label="移除"
              onPress={() => {
                onRemove(movement.id);
              }}
            />
          </PeerCell>
        </PeerRow>
        {blocked === movement.id ? (
          <Text role="body">已有紀錄，不能移除</Text>
        ) : null}
      </Surface>
    );
  }

  const dock =
    step.kind === "detail" ? (
      <PrimaryButton
        label="加入動作"
        onPress={() => {
          setStep({ kind: "compose", categoryId: step.categoryId });
        }}
      />
    ) : undefined;

  return (
    <Screen
      back={
        prior
          ? () => {
              setStep(prior);
            }
          : true
      }
      dock={dock}
    >
      <Text role="largeTitle">{titleFor(step, program)}</Text>
      {step.kind === "region" ? (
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
      {step.kind === "category" ? (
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
      ) : null}
      {detailId && state.gyms.length === 0 ? (
        <Text role="body">排名需要一間健身房</Text>
      ) : null}
      {detailId && rankedGym ? (
        <PeerRow>
          {state.gyms.map((gym) => (
            <PeerCell key={gym.id}>
              <Choice
                label={gym.name}
                selected={gym.id === rankedGym.id}
                onPress={() => {
                  setPickedGymId(gym.id);
                }}
                accessibilityLabel={gym.name}
                testID={`library-gym-${gym.id}`}
              />
            </PeerCell>
          ))}
        </PeerRow>
      ) : null}
      {detailId && movements.length === 0 ? (
        <Text role="body">這個分類還沒有動作</Text>
      ) : null}
      {detailId && rankedGym && members.length > 0 ? (
        <Stack gap="sm">
          {members.map((movement, index) =>
            movementCard(movement, { index, count: members.length }),
          )}
        </Stack>
      ) : null}
      {detailId && rankedGym && others.length > 0 ? (
        <Text role="body">不在這間</Text>
      ) : null}
      {detailId && rankedGym && others.length > 0 ? (
        <Stack gap="sm">
          {others.map((movement) => movementCard(movement, null))}
        </Stack>
      ) : null}
      {detailId && !rankedGym && movements.length > 0 ? (
        <Stack gap="sm">
          {movements.map((movement) => movementCard(movement, null))}
        </Stack>
      ) : null}
    </Screen>
  );
}

function titleFor(
  step: Exclude<CatalogStep, { kind: "compose" }>,
  program: Parameters<typeof categoryLabel>[0],
): string {
  if (step.kind === "region") return "動作庫";
  if (step.kind === "category") return regionLabel(program, step.regionId);
  return categoryLabel(program, { categoryId: step.categoryId });
}

function gymCaption(movement: Movement, gyms: MovementListGyms): string {
  const names = movement.gymIds.flatMap((id) => {
    const name = gyms.find((gym) => gym.id === id)?.name;
    return name ? [name] : [];
  });
  if (names.length === 0) return "未標健身房";
  return names.join("、");
}

type MovementListGyms = readonly {
  id: Movement["gymIds"][number];
  name: string;
}[];
