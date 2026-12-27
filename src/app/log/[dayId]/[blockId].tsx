import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { formatWeight, type PositionalSet } from "../../../domain/entry";
import {
  formatPeak,
  formatReps,
  formatRest,
  formatRir,
  formatTrainingDate,
} from "../../../domain/format";
import { present } from "../../../domain/present";
import {
  category,
  categoryLabel,
  isBlockId,
  isDayId,
  type BlockId,
  type CategoryId,
  type DayId,
  type Range,
  type VisitId,
} from "../../../domain/program";
import { movementsForLog } from "../../../domain/gym";
import {
  lastMovementForCategory,
  peakBefore,
  recentSessions,
} from "../../../domain/session";
import { useTraining } from "../../../state/training";
import { AddMovement } from "../../../ui/add-movement";
import { Choice } from "../../../ui/choice";
import { MovementNote } from "../../../ui/movement-note";
import { MovementPhotos } from "../../../ui/movement-photos";
import { localToday } from "../../../ui/date";
import { Field } from "../../../ui/field";
import { PeerCell, PeerRow } from "../../../ui/peer";
import { BorderButton, PrimaryButton, Screen } from "../../../ui/screen";
import { Stack } from "../../../ui/stack";
import { Surface } from "../../../ui/surface";
import { Text } from "../../../ui/text";

export default function LogScreen() {
  const params = useLocalSearchParams<{
    dayId?: string | string[];
    blockId?: string | string[];
  }>();
  const rawDay = one(params.dayId);
  const rawBlock = one(params.blockId);
  const dayId = isDayId(rawDay) ? rawDay : null;
  const blockId = isBlockId(rawBlock) ? rawBlock : null;
  const training = useTraining();
  const { program, state, openVisit } = training;
  const dayPlan = dayPlanFor(dayId, state.plan);
  const block = blockFor(dayPlan, blockId);
  const found = block
    ? category(program, { categoryId: block.categoryId })
    : null;
  const today = localToday(new Date());
  const routeKey = logRouteKey(state.plan, rawDay, rawBlock, today);
  const [route, setRoute] = useState(routeKey);
  const [activeVisit, setActiveVisit] = useState<VisitId | null>(null);
  const [picking, setPicking] = useState(true);

  if (route !== routeKey) {
    setRoute(routeKey);
    setActiveVisit(null);
    setPicking(true);
  }

  useEffect(() => {
    if (!dayId) return;
    if (dayPlan && !block) return;
    const now = new Date();
    const result = openVisit({ dayId, today, now: now.toISOString() });
    if (!result.ok) return;
    setActiveVisit(result.visitId);
  }, [block, dayId, dayPlan, openVisit, today]);

  return (
    <LogBody
      dayPlan={dayPlan}
      dayId={dayId}
      block={block}
      found={found}
      state={state}
      activeVisit={activeVisit}
      picking={picking}
      onPicked={() => {
        setPicking(false);
      }}
      onPickAgain={() => {
        setPicking(true);
      }}
    />
  );
}

function LogBody({
  dayPlan,
  dayId,
  block,
  found,
  state,
  activeVisit,
  picking,
  onPicked,
  onPickAgain,
}: {
  dayPlan: ReturnType<typeof dayPlanFor>;
  dayId: DayId | null;
  block: ReturnType<typeof blockFor>;
  found: ReturnType<typeof category>;
  state: ReturnType<typeof useTraining>["state"];
  activeVisit: VisitId | null;
  picking: boolean;
  onPicked: () => void;
  onPickAgain: () => void;
}) {
  const missing = missingLogScreen(dayPlan, dayId, block, found);
  if (missing) return missing;
  return (
    <LogReady
      state={state}
      activeVisit={activeVisit}
      block={present(block, "block")}
      found={present(found, "category")}
      picking={picking}
      onPicked={onPicked}
      onPickAgain={onPickAgain}
    />
  );
}

function LogReady({
  state,
  activeVisit,
  block,
  found,
  picking,
  onPicked,
  onPickAgain,
}: {
  state: ReturnType<typeof useTraining>["state"];
  activeVisit: VisitId | null;
  block: NonNullable<ReturnType<typeof blockFor>>;
  found: NonNullable<ReturnType<typeof category>>;
  picking: boolean;
  onPicked: () => void;
  onPickAgain: () => void;
}) {
  const visit = visitById(state, activeVisit);
  const log = visit?.slots.find((item) => item.blockId === block.id) ?? null;
  if (!visit || !log) return <Screen back avoidKeyboard />;
  const movement = movementById(state, log.movementId);
  if (picking || !movement) {
    return (
      <LogPicker
        foundId={found.id}
        visitId={visit.id}
        blockId={block.id}
        onPicked={onPicked}
      />
    );
  }
  return (
    <LogEditor
      visitId={visit.id}
      blockId={block.id}
      movementId={movement.id}
      movementName={movement.name}
      categoryId={movement.categoryId}
      reps={block.reps}
      rir={found.rir}
      restSec={found.restSec}
      rows={log.rows}
      onPickAgain={onPickAgain}
    />
  );
}

function visitById(
  state: ReturnType<typeof useTraining>["state"],
  activeVisit: VisitId | null,
) {
  if (!activeVisit) return null;
  return present(
    state.visits.find((item) => item.id === activeVisit),
    "visit",
  );
}

function movementById(
  state: ReturnType<typeof useTraining>["state"],
  movementId:
    ReturnType<typeof useTraining>["state"]["movements"][number]["id"] | null,
) {
  if (!movementId) return null;
  return present(
    state.movements.find((item) => item.id === movementId),
    "movement",
  );
}

function logRouteKey(
  plan: ReturnType<typeof useTraining>["state"]["plan"],
  rawDay: string,
  rawBlock: string,
  today: string,
) {
  const planId = plan ? plan.id : "";
  return `${planId}:${rawDay}:${rawBlock}:${today}`;
}

function missingLogScreen(
  dayPlan: ReturnType<typeof dayPlanFor>,
  dayId: DayId | null,
  block: ReturnType<typeof blockFor>,
  found: ReturnType<typeof category>,
) {
  if (!dayPlan || !dayId) {
    return (
      <Screen back>
        <Text role="largeTitle">找不到這一天</Text>
      </Screen>
    );
  }
  if (!block || !found) {
    return (
      <Screen back>
        <Text role="largeTitle">找不到這個種類</Text>
      </Screen>
    );
  }
  return null;
}

function dayPlanFor(
  dayId: DayId | null,
  plan: ReturnType<typeof useTraining>["state"]["plan"],
) {
  if (!dayId || !plan) return null;
  return plan.week.days.find((item) => item.id === dayId) ?? null;
}

function blockFor(
  dayPlan: ReturnType<typeof dayPlanFor>,
  blockId: BlockId | null,
) {
  if (!dayPlan || !blockId) return null;
  return dayPlan.blocks.find((item) => item.id === blockId) ?? null;
}

function LogPicker({
  foundId,
  visitId,
  blockId,
  onPicked,
}: {
  foundId: CategoryId;
  visitId: VisitId;
  blockId: BlockId;
  onPicked: () => void;
}) {
  const { program, state, chooseMovement } = useTraining();
  const lastUsed = lastMovementForCategory(state, {
    categoryId: foundId,
    excludingVisitId: visitId,
  });
  const choices = movementsForLog(state, {
    categoryId: foundId,
    gymId: state.currentGymId,
    lastUsedId: lastUsed,
  });
  return (
    <Screen back avoidKeyboard>
      <Text role="largeTitle">選動作</Text>
      <Text role="body" tone="secondary">
        {categoryLabel(program, { categoryId: foundId })}
      </Text>
      <GymChoices />
      {choices.length === 0 ? (
        <Text role="body">
          {state.currentGymId ? "這間沒有這個種類的動作" : "這種類還沒有動作"}
        </Text>
      ) : (
        <PeerRow>
          {choices.map((item) => (
            <PeerCell key={item.id}>
              <Surface
                testID={`movement-${item.id}`}
                onPress={() => {
                  chooseMovement({
                    visitId,
                    blockId,
                    movementId: item.id,
                  });
                  onPicked();
                }}
              >
                <Text role="title">{item.name}</Text>
                <MovementPhotos photoIds={item.photoIds} />
                {item.bias === "shifted" ? (
                  <Text role="caption" tone="secondary">
                    偏差
                  </Text>
                ) : null}
                {item.id === lastUsed ? (
                  <Text role="caption" tone="accent">
                    上次使用
                  </Text>
                ) : null}
              </Surface>
            </PeerCell>
          ))}
        </PeerRow>
      )}
      <AddMovement categoryId={foundId} gymId={state.currentGymId} />
    </Screen>
  );
}

function GymChoices() {
  const { state, setCurrentGym } = useTraining();
  if (state.gyms.length === 0) return null;
  return (
    <>
      <PeerRow>
        {state.gyms.map((gym) => (
          <PeerCell key={gym.id}>
            <Choice
              label={gym.name}
              selected={state.currentGymId === gym.id}
              onPress={() => setCurrentGym({ gymId: gym.id })}
              accessibilityLabel={gym.name}
            />
          </PeerCell>
        ))}
      </PeerRow>
      {state.currentGymId ? (
        <BorderButton
          label="不限健身房"
          onPress={() => setCurrentGym({ gymId: null })}
        />
      ) : null}
    </>
  );
}

function LogEditor({
  visitId,
  blockId,
  movementId,
  movementName,
  categoryId,
  reps,
  rir,
  restSec,
  rows,
  onPickAgain,
}: {
  visitId: VisitId;
  blockId: BlockId;
  movementId: ReturnType<
    typeof useTraining
  >["state"]["movements"][number]["id"];
  movementName: string;
  categoryId: CategoryId;
  reps: Range;
  rir: Range;
  restSec: Range;
  rows: readonly { weight: string; reps: string }[];
  onPickAgain: () => void;
}) {
  const { program, state, editSet, resetPeak, save, clean } = useTraining();
  const peak = peakBefore(state, {
    movementId,
    excludingVisitId: visitId,
  });
  const visit = present(
    state.visits.find((item) => item.id === visitId),
    "visit",
  );
  const sessions = recentSessions(state, {
    planId: visit.planId,
    dayId: visit.dayId,
    blockId,
    movementId,
    excludingVisitId: visitId,
  });
  return (
    <Screen
      back
      avoidKeyboard
      dock={
        <PrimaryButton
          testID="save-log"
          label={clean ? "已儲存" : "儲存"}
          onPress={() => void save()}
        />
      }
    >
      <Text role="largeTitle">{movementName}</Text>
      <Text role="body" tone="secondary">
        {categoryLabel(program, { categoryId })}
      </Text>
      <MovementNote movementId={movementId} />
      <Text role="body">
        {formatReps(reps)} {formatRir(rir)} {formatRest(restSec)}
      </Text>
      <BorderButton label="換動作" onPress={onPickAgain} />
      {peak.length > 0 ? (
        <BorderButton
          testID="reset-peak"
          label="重設最佳"
          onPress={() => {
            resetPeak({ movementId, visitId, blockId });
          }}
        />
      ) : null}
      {rows.map((row, index) => (
        <SetCard
          key={index}
          index={index}
          row={row}
          peak={peak}
          visitId={visitId}
          blockId={blockId}
          editSet={editSet}
        />
      ))}
      <SessionHistory sessions={sessions} movements={state.movements} />
    </Screen>
  );
}

function SetCard({
  index,
  row,
  peak,
  visitId,
  blockId,
  editSet,
}: {
  index: number;
  row: { weight: string; reps: string };
  peak: readonly PositionalSet[];
  visitId: VisitId;
  blockId: BlockId;
  editSet: ReturnType<typeof useTraining>["editSet"];
}) {
  return (
    <Surface>
      <Text role="title">第{index + 1}組</Text>
      <Text
        testID={`set-history-${String(index)}`}
        role="caption"
        tone="secondary"
      >
        {historyLine(peak, index)}
      </Text>
      <Stack direction="row" gap="sm">
        <Stack gap="xs" grow>
          <Text role="caption">重量</Text>
          <Field
            accessibilityLabel={`第${String(index + 1)}組 重量`}
            testID={`set-weight-${String(index)}`}
            value={row.weight}
            onChangeText={(weight) => {
              editSet({
                visitId,
                blockId,
                index,
                weight,
                reps: row.reps,
              });
            }}
            keyboardType="decimal-pad"
            inputMode="decimal"
          />
        </Stack>
        <Stack gap="xs" grow>
          <Text role="caption">次數</Text>
          <Field
            accessibilityLabel={`第${String(index + 1)}組 次數`}
            testID={`set-reps-${String(index)}`}
            value={row.reps}
            onChangeText={(reps) => {
              editSet({
                visitId,
                blockId,
                index,
                weight: row.weight,
                reps,
              });
            }}
            keyboardType="number-pad"
            inputMode="numeric"
          />
        </Stack>
      </Stack>
    </Surface>
  );
}

function SessionHistory({
  sessions,
  movements,
}: {
  sessions: ReturnType<typeof recentSessions>;
  movements: ReturnType<typeof useTraining>["state"]["movements"];
}) {
  return (
    <Stack gap="sm" testID="session-history">
      <Text role="title">歷史紀錄</Text>
      {sessions.length === 0 ? (
        <Text role="body">還沒有紀錄</Text>
      ) : (
        sessions.map((session) => {
          const name = present(
            movements.find((item) => item.id === session.movementId),
            "movement",
          ).name;
          return (
            <Surface
              key={session.visitId}
              testID={`session-history-${session.visitId}`}
            >
              <Text role="body">
                {formatTrainingDate(session.trainingDate)}{" "}
                {localClock(session.updatedAt)}
              </Text>
              <Text role="body">{name}</Text>
              <Text role="caption" tone="secondary">
                {formatPeak(session.sets)}
              </Text>
            </Surface>
          );
        })
      )}
    </Stack>
  );
}

function historyLine(peak: readonly PositionalSet[], index: number): string {
  const found = peak.find((item) => item.index === index);
  if (!found) return "沒有最佳";
  return `最佳 ${formatWeight(found.weight)} kg × ${String(found.reps)}`;
}

function localClock(iso: string): string {
  const date = new Date(iso);
  const hours = date.getHours().toString().padStart(2, "0");
  const minutes = date.getMinutes().toString().padStart(2, "0");
  return `${hours}:${minutes}`;
}

function one(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}
