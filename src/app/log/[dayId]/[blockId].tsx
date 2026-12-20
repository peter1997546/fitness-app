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
import {
  category,
  categoryLabel,
  isBlockId,
  isDayId,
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
  const {
    program,
    state,
    openVisit,
    chooseMovement,
    editSet,
    resetPeak,
    save,
    clean,
    setCurrentGym,
  } = useTraining();
  const dayPlan =
    dayId && state.plan
      ? (state.plan.week.days.find((item) => item.id === dayId) ?? null)
      : null;
  const block =
    dayPlan && blockId
      ? (dayPlan.blocks.find((item) => item.id === blockId) ?? null)
      : null;
  const found = block
    ? category(program, { categoryId: block.categoryId })
    : null;
  const today = localToday(new Date());
  const routeKey = `${state.plan?.id ?? ""}:${rawDay}:${rawBlock}:${today}`;
  const [route, setRoute] = useState(routeKey);
  const [activeVisit, setActiveVisit] = useState<VisitId | null>(null);
  const [picking, setPicking] = useState(true);

  if (route !== routeKey) {
    setRoute(routeKey);
    setActiveVisit(null);
    setPicking(true);
  }

  useEffect(() => {
    if (!dayId || !dayPlan || !block) return;
    const now = new Date();
    const result = openVisit({ dayId, today, now: now.toISOString() });
    if (!result.ok) return;
    setActiveVisit(result.visitId);
  }, [block, dayId, dayPlan, openVisit, today]);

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

  const visit = activeVisit
    ? (state.visits.find((item) => item.id === activeVisit) ?? null)
    : null;
  const log = visit?.slots.find((item) => item.blockId === block.id) ?? null;
  if (!visit || !log) return <Screen back avoidKeyboard />;

  const movement = log.movementId
    ? (state.movements.find((item) => item.id === log.movementId) ?? null)
    : null;
  const showList = picking || !movement;

  if (showList) {
    const lastUsed = lastMovementForCategory(state, {
      categoryId: found.id,
      excludingVisitId: visit.id,
    });
    const choices = movementsForLog(state, {
      categoryId: found.id,
      gymId: state.currentGymId,
      lastUsedId: lastUsed,
    });
    return (
      <Screen back avoidKeyboard>
        <Text role="largeTitle">選動作</Text>
        <Text role="body" tone="secondary">
          {categoryLabel(program, { categoryId: found.id })}
        </Text>
        {state.gyms.length > 0 ? (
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
        ) : null}
        {state.currentGymId ? (
          <BorderButton
            label="不限健身房"
            onPress={() => setCurrentGym({ gymId: null })}
          />
        ) : null}
        {choices.length === 0 ? (
          <Text role="body">
            {state.currentGymId ? "這間沒有這個種類的動作" : "這種類還沒有動作"}
          </Text>
        ) : null}
        {choices.length > 0 ? (
          <PeerRow>
            {choices.map((item) => (
              <PeerCell key={item.id}>
                <Surface
                  testID={`movement-${item.id}`}
                  onPress={() => {
                    chooseMovement({
                      visitId: visit.id,
                      blockId: block.id,
                      movementId: item.id,
                    });
                    setPicking(false);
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
        ) : null}
        <AddMovement categoryId={found.id} gymId={state.currentGymId} />
      </Screen>
    );
  }

  const peak = peakBefore(state, {
    movementId: movement.id,
    excludingVisitId: visit.id,
  });
  const sessions = recentSessions(state, {
    planId: visit.planId,
    dayId: visit.dayId,
    blockId: block.id,
    movementId: movement.id,
    excludingVisitId: visit.id,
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
      <Text role="largeTitle">{movement.name}</Text>
      <Text role="body" tone="secondary">
        {categoryLabel(program, { categoryId: movement.categoryId })}
      </Text>
      <MovementNote movementId={movement.id} />
      <Text role="body">
        {formatReps(block.reps)} {formatRir(found.rir)}{" "}
        {formatRest(found.restSec)}
      </Text>
      <BorderButton
        label="換動作"
        onPress={() => {
          setPicking(true);
        }}
      />
      {peak.length > 0 ? (
        <BorderButton
          testID="reset-peak"
          label="重設最佳"
          onPress={() => {
            resetPeak({
              movementId: movement.id,
              visitId: visit.id,
              blockId: block.id,
            });
          }}
        />
      ) : null}
      {log.rows.map((row, index) => (
        <Surface key={index}>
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
                    visitId: visit.id,
                    blockId: block.id,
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
                    visitId: visit.id,
                    blockId: block.id,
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
      ))}
      <Stack gap="sm" testID="session-history">
        <Text role="title">歷史紀錄</Text>
        {sessions.length === 0 ? (
          <Text role="body">還沒有紀錄</Text>
        ) : (
          sessions.map((session) => {
            const name =
              state.movements.find((item) => item.id === session.movementId)
                ?.name ?? "";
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
    </Screen>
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
