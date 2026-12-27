import { router } from "expo-router";
import { useState } from "react";
import { formatPeak, formatTrainingDate } from "../../domain/format";
import { movementsForLog } from "../../domain/gym";
import {
  categoryLabel,
  type CategoryId,
  type GymId,
  type MovementId,
} from "../../domain/program";
import { present } from "../../domain/present";
import { movementProgress, type Movement } from "../../domain/session";
import { useTraining } from "../../state/training";
import { Choice } from "../../ui/choice";
import {
  catalogRegions,
  categoriesIn,
  regionLabel,
  retreatCatalog,
  type CatalogStep,
  type RegionId,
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
  const detailId = step.kind === "detail" ? step.categoryId : null;
  const rankedGym = rankedGymOf(state, pickedGymId);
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
        <RegionBoard
          program={program}
          onPick={(regionId) => {
            setStep({ kind: "category", regionId });
          }}
        />
      ) : null}
      {step.kind === "category" ? (
        <CategoryBoard
          program={program}
          regionId={step.regionId}
          onPick={(categoryId) => {
            setStep({ kind: "detail", categoryId });
          }}
        />
      ) : null}
      {detailId ? (
        <DetailBoard
          detailId={detailId}
          rankedGym={rankedGym}
          blocked={blocked}
          onPickGym={setPickedGymId}
          onRemove={(movementId) => {
            const result = removeMovement({ movementId });
            if (!result.ok && result.reason === "logged") {
              setBlocked(movementId);
              return;
            }
            setBlocked(null);
          }}
          moveInRank={moveInRank}
        />
      ) : null}
    </Screen>
  );
}

function rankedGymOf(
  state: ReturnType<typeof useTraining>["state"],
  pickedGymId: GymId | null,
) {
  return (
    state.gyms.find((gym) => gym.id === pickedGymId) ??
    state.gyms.find((gym) => gym.id === state.currentGymId) ??
    state.gyms[0] ??
    null
  );
}

function RegionBoard({
  program,
  onPick,
}: {
  program: ReturnType<typeof useTraining>["program"];
  onPick: (regionId: RegionId) => void;
}) {
  return (
    <FillBoard>
      {catalogRegions(program).map((region) => (
        <Surface
          key={region.id}
          fill
          onPress={() => {
            onPick(region.id);
          }}
        >
          <Text role="title">{region.label}</Text>
        </Surface>
      ))}
    </FillBoard>
  );
}

function CategoryBoard({
  program,
  regionId,
  onPick,
}: {
  program: ReturnType<typeof useTraining>["program"];
  regionId: RegionId;
  onPick: (categoryId: CategoryId) => void;
}) {
  return (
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
  );
}

function DetailBoard({
  detailId,
  rankedGym,
  blocked,
  onPickGym,
  onRemove,
  moveInRank,
}: {
  detailId: CategoryId;
  rankedGym: ReturnType<typeof rankedGymOf>;
  blocked: MovementId | null;
  onPickGym: (gymId: GymId) => void;
  onRemove: (movementId: MovementId) => void;
  moveInRank: ReturnType<typeof useTraining>["moveInRank"];
}) {
  const { state } = useTraining();
  const movements = state.movements.filter(
    (item) => item.categoryId === detailId,
  );
  const members = rankedGym
    ? movementsForLog(state, {
        categoryId: detailId,
        gymId: rankedGym.id,
        lastUsedId: null,
      })
    : [];
  const others = rankedGym
    ? movements.filter((item) => !item.gymIds.includes(rankedGym.id))
    : movements;
  return (
    <>
      {state.gyms.length === 0 ? (
        <Text role="body">排名需要一間健身房</Text>
      ) : null}
      {rankedGym ? (
        <GymChoices
          gyms={state.gyms}
          rankedGymId={rankedGym.id}
          onPickGym={onPickGym}
        />
      ) : null}
      {movements.length === 0 ? (
        <Text role="body">這個分類還沒有動作</Text>
      ) : null}
      <RankedLists
        rankedGym={rankedGym}
        members={members}
        others={others}
        movements={movements}
        detailId={detailId}
        blocked={blocked}
        onRemove={onRemove}
        moveInRank={moveInRank}
      />
    </>
  );
}

function RankedLists({
  rankedGym,
  members,
  others,
  movements,
  detailId,
  blocked,
  onRemove,
  moveInRank,
}: {
  rankedGym: ReturnType<typeof rankedGymOf>;
  members: readonly Movement[];
  others: readonly Movement[];
  movements: readonly Movement[];
  detailId: CategoryId;
  blocked: MovementId | null;
  onRemove: (movementId: MovementId) => void;
  moveInRank: ReturnType<typeof useTraining>["moveInRank"];
}) {
  if (!rankedGym) {
    if (movements.length === 0) return null;
    return (
      <CardStack
        movements={movements}
        ranked={false}
        rankedGym={rankedGym}
        detailId={detailId}
        blocked={blocked}
        onRemove={onRemove}
        moveInRank={moveInRank}
      />
    );
  }
  return (
    <>
      {members.length > 0 ? (
        <CardStack
          movements={members}
          ranked
          rankedGym={rankedGym}
          detailId={detailId}
          blocked={blocked}
          onRemove={onRemove}
          moveInRank={moveInRank}
        />
      ) : null}
      {others.length > 0 ? <Text role="body">不在這間</Text> : null}
      {others.length > 0 ? (
        <CardStack
          movements={others}
          ranked={false}
          rankedGym={rankedGym}
          detailId={detailId}
          blocked={blocked}
          onRemove={onRemove}
          moveInRank={moveInRank}
        />
      ) : null}
    </>
  );
}

function CardStack({
  movements,
  ranked,
  rankedGym,
  detailId,
  blocked,
  onRemove,
  moveInRank,
}: {
  movements: readonly Movement[];
  ranked: boolean;
  rankedGym: ReturnType<typeof rankedGymOf>;
  detailId: CategoryId;
  blocked: MovementId | null;
  onRemove: (movementId: MovementId) => void;
  moveInRank: ReturnType<typeof useTraining>["moveInRank"];
}) {
  return (
    <Stack gap="sm">
      {movements.map((movement, index) => (
        <MovementCard
          key={movement.id}
          movement={movement}
          rank={ranked ? { index, count: movements.length } : null}
          rankedGym={rankedGym}
          detailId={detailId}
          blocked={blocked}
          onRemove={onRemove}
          moveInRank={moveInRank}
        />
      ))}
    </Stack>
  );
}

function GymChoices({
  gyms,
  rankedGymId,
  onPickGym,
}: {
  gyms: ReturnType<typeof useTraining>["state"]["gyms"];
  rankedGymId: GymId;
  onPickGym: (gymId: GymId) => void;
}) {
  return (
    <PeerRow>
      {gyms.map((gym) => (
        <PeerCell key={gym.id}>
          <Choice
            label={gym.name}
            selected={gym.id === rankedGymId}
            onPress={() => {
              onPickGym(gym.id);
            }}
            accessibilityLabel={gym.name}
            testID={`library-gym-${gym.id}`}
          />
        </PeerCell>
      ))}
    </PeerRow>
  );
}

function MovementCard({
  movement,
  rank,
  rankedGym,
  detailId,
  blocked,
  onRemove,
  moveInRank,
}: {
  movement: Movement;
  rank: { readonly index: number; readonly count: number } | null;
  rankedGym: ReturnType<typeof rankedGymOf>;
  detailId: CategoryId;
  blocked: MovementId | null;
  onRemove: (movementId: MovementId) => void;
  moveInRank: ReturnType<typeof useTraining>["moveInRank"];
}) {
  const { state } = useTraining();
  const progress = movementProgress(state, movement.id);
  const showMoves = rank !== null && rank.count >= 2 && rankedGym !== null;
  return (
    <Surface>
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
        <RankButtons
          showMoves={showMoves}
          rank={rank}
          rankedGym={rankedGym}
          detailId={detailId}
          movementId={movement.id}
          moveInRank={moveInRank}
        />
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

function RankButtons({
  showMoves,
  rank,
  rankedGym,
  detailId,
  movementId,
  moveInRank,
}: {
  showMoves: boolean;
  rank: { readonly index: number; readonly count: number } | null;
  rankedGym: ReturnType<typeof rankedGymOf>;
  detailId: CategoryId;
  movementId: MovementId;
  moveInRank: ReturnType<typeof useTraining>["moveInRank"];
}) {
  if (!showMoves || !rank || !rankedGym) return null;
  return (
    <>
      {rank.index > 0 ? (
        <PeerCell>
          <BorderButton
            label="上移"
            testID={`rank-up-${movementId}`}
            onPress={() =>
              moveInRank({
                gymId: rankedGym.id,
                categoryId: detailId,
                movementId,
                direction: "up",
              })
            }
          />
        </PeerCell>
      ) : null}
      {rank.index < rank.count - 1 ? (
        <PeerCell>
          <BorderButton
            label="下移"
            testID={`rank-down-${movementId}`}
            onPress={() =>
              moveInRank({
                gymId: rankedGym.id,
                categoryId: detailId,
                movementId,
                direction: "down",
              })
            }
          />
        </PeerCell>
      ) : null}
    </>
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
    const gym = gyms.find((item) => item.id === id);
    return [present(gym, "gym").name];
  });
  if (names.length === 0) return "未標健身房";
  return names.join("、");
}

type MovementListGyms = readonly {
  id: Movement["gymIds"][number];
  name: string;
}[];
