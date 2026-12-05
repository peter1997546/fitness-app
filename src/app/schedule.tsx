import { router } from "expo-router";
import { useState } from "react";
import { designProgram, makeBrief, type Brief, type SchedulableBucket } from "../domain/design";
import { categoryLabel, slot, type DayCount, type Week } from "../domain/program";
import { useTraining } from "../state/training";
import { Choice } from "../ui/choice";
import { Field } from "../ui/field";
import { BorderButton, PrimaryButton, Screen } from "../ui/screen";
import { Stack } from "../ui/stack";
import { Surface } from "../ui/surface";
import { Text } from "../ui/text";

const DAY_COUNTS: readonly DayCount[] = [3, 4, 5, 6];

const PICKS: readonly (readonly [SchedulableBucket, string])[] = [
  ["lats", "背闊"],
  ["chest", "胸"],
  ["side_delts", "側三角"],
  ["rear_delts", "後三角"],
  ["triceps", "三頭"],
  ["biceps", "二頭"],
  ["quads", "股四頭"],
  ["hamstrings", "腿後"],
  ["calves", "小腿"],
  ["glute_med", "臀中肌"],
];

type Step =
  | { id: "days" }
  | { id: "recovery"; dayCount: DayCount }
  | { id: "priority"; dayCount: DayCount; recovery: Brief["recovery"] }
  | {
      id: "maintain";
      dayCount: DayCount;
      recovery: Brief["recovery"];
      priority: readonly SchedulableBucket[];
    }
  | { id: "review"; brief: Brief; week: Week };

type Picks = {
  readonly dayCount: DayCount | null;
  readonly recovery: Brief["recovery"] | null;
  readonly priority: readonly SchedulableBucket[];
  readonly maintain: readonly SchedulableBucket[];
};

export default function Schedule() {
  const { program, state, adoptPlan, savePlan } = useTraining();
  const saved = state.plan?.brief ?? null;
  const [step, setStep] = useState<Step>({ id: "days" });
  const [dayCount, setDayCount] = useState<DayCount | null>(saved?.dayCount ?? null);
  const [recovery, setRecovery] = useState<Brief["recovery"] | null>(saved?.recovery ?? null);
  const [priority, setPriority] = useState<readonly SchedulableBucket[]>(prioritySelection(saved));
  const [maintain, setMaintain] = useState<readonly SchedulableBucket[]>(maintainSelection(saved));
  const picks: Picks = { dayCount, recovery, priority, maintain };
  const [planName, setPlanName] = useState("");
  const [planMessage, setPlanMessage] = useState<string | null>(null);
  const [needsOverwrite, setNeedsOverwrite] = useState(false);

  function storePlan(overwrite: boolean) {
    if (step.id !== "review") return;
    const result = savePlan({
      name: planName,
      overwrite,
      plan: { brief: step.brief, week: step.week },
    });
    if (!result.ok) {
      if (result.reason === "empty_name") setPlanMessage("請輸入課表名稱");
      else if (result.reason === "name_too_long") setPlanMessage("名稱太長");
      else {
        setPlanMessage("已有同名課表");
        setNeedsOverwrite(true);
      }
      return;
    }
    router.replace("/");
  }
  const prior = retreat(step);
  const blocked = step.id === "recovery" && recovery !== null && needsGoodRecovery(step.dayCount, recovery);

  return (
    <Screen back>
      <Text role="largeTitle">{titleFor(step)}</Text>
      {step.id === "priority" ? (
        <Text role="body" tone="secondary">
          選這週要先長大的部位。可以不選。
        </Text>
      ) : null}
      {step.id === "maintain" ? (
        <Text role="body" tone="secondary">
          這些部位用維持組數，不跟著天數加。
        </Text>
      ) : null}
      {step.id === "days" ? (
        <Stack direction="row" gap="sm">
          {DAY_COUNTS.map((count) => (
            <Choice
              key={count}
              grow
              label={`${count} 天`}
              selected={dayCount === count}
              onPress={() => setDayCount(count)}
              accessibilityLabel={`${count} 天`}
            />
          ))}
        </Stack>
      ) : null}
      {step.id === "recovery" ? (
        <Stack direction="row" gap="sm">
          <Choice
            grow
            label="普通"
            selected={recovery === "ordinary"}
            onPress={() => setRecovery("ordinary")}
            accessibilityLabel="普通"
          />
          <Choice
            grow
            label="好"
            selected={recovery === "good"}
            onPress={() => setRecovery("good")}
            accessibilityLabel="好"
          />
        </Stack>
      ) : null}
      {step.id === "priority" ? (
        <Stack gap="sm">
          {PICKS.map(([bucket, label]) => (
            <Choice
              key={bucket}
              label={label}
              selected={priority.includes(bucket)}
              onPress={() => setPriority((current) => toggle(current, bucket))}
              accessibilityLabel={label}
            />
          ))}
        </Stack>
      ) : null}
      {step.id === "maintain" ? (
        <Stack gap="sm">
          {PICKS.filter(([bucket]) => !step.priority.includes(bucket)).map(([bucket, label]) => (
            <Choice
              key={bucket}
              label={label}
              selected={maintain.includes(bucket)}
              onPress={() => setMaintain((current) => toggle(current, bucket))}
              accessibilityLabel={label}
            />
          ))}
        </Stack>
      ) : null}
      {step.id === "review"
        ? step.week.days.map((dayPlan) => (
            <Surface key={dayPlan.id}>
              <Text role="title">{dayPlan.label}</Text>
              {dayPlan.blocks.map((block) => {
                const programSlot = slot(program, { slotId: block.slotId });
                if (!programSlot) return null;
                return (
                  <Text key={block.slotId} role="body">
                    {categoryLabel(program, { categoryId: programSlot.categoryId })} {block.sets} 組
                  </Text>
                );
              })}
            </Surface>
          ))
        : null}
      {blocked ? <Text role="body">5 天和 6 天要恢復好。</Text> : null}
      {prior ? <BorderButton label="上一步" onPress={() => setStep(prior)} /> : null}
      {step.id === "review" ? (
        <Text role="body" tone="secondary">
          已存的課表會留著
        </Text>
      ) : null}
      {step.id === "review" ? (
        <Field
          value={planName}
          onChangeText={(value) => {
            setPlanName(value);
            setPlanMessage(null);
            setNeedsOverwrite(false);
          }}
          placeholder="請輸入課表名稱"
        />
      ) : null}
      {step.id === "review" && planMessage ? <Text role="body">{planMessage}</Text> : null}
      {step.id === "review" ? (
        <PrimaryButton
          label="使用這份課表"
          onPress={() => {
            adoptPlan({ brief: step.brief, week: step.week });
            router.replace("/");
          }}
        />
      ) : null}
      {step.id === "review" ? (
        <BorderButton label="儲存課表" onPress={() => storePlan(false)} />
      ) : null}
      {step.id === "review" && needsOverwrite ? (
        <PrimaryButton label="覆蓋" onPress={() => storePlan(true)} />
      ) : null}
      {showForward(step, picks) ? (
        <PrimaryButton
          label="下一步"
          onPress={() => {
            const next = advance(step, picks);
            if (next) setStep(next);
          }}
        />
      ) : null}
    </Screen>
  );
}

function titleFor(step: Step): string {
  if (step.id === "days") return "每週幾天";
  if (step.id === "recovery") return "恢復";
  if (step.id === "priority") return "優先";
  if (step.id === "maintain") return "維持";
  return "這一份";
}

function showForward(step: Step, picks: Picks): boolean {
  if (step.id === "days") return picks.dayCount !== null;
  if (step.id === "recovery") {
    return picks.recovery !== null && !needsGoodRecovery(step.dayCount, picks.recovery);
  }
  return step.id === "priority" || step.id === "maintain";
}

function needsGoodRecovery(dayCount: DayCount, recovery: Brief["recovery"]): boolean {
  return (dayCount === 5 || dayCount === 6) && recovery === "ordinary";
}

function retreat(step: Step): Step | null {
  if (step.id === "days") return null;
  if (step.id === "recovery") return { id: "days" };
  if (step.id === "priority") return { id: "recovery", dayCount: step.dayCount };
  if (step.id === "maintain") return { id: "priority", dayCount: step.dayCount, recovery: step.recovery };
  return {
    id: "maintain",
    dayCount: step.brief.dayCount,
    recovery: step.brief.recovery,
    priority: step.brief.priority,
  };
}

function advance(step: Step, picks: Picks): Step | null {
  if (step.id === "days") {
    if (picks.dayCount === null) return null;
    return { id: "recovery", dayCount: picks.dayCount };
  }
  if (step.id === "recovery") {
    if (picks.recovery === null || needsGoodRecovery(step.dayCount, picks.recovery)) return null;
    return { id: "priority", dayCount: step.dayCount, recovery: picks.recovery };
  }
  if (step.id === "priority") {
    return { id: "maintain", dayCount: step.dayCount, recovery: step.recovery, priority: picks.priority };
  }
  if (step.id === "maintain") return designedReview(step, picks);
  if (step.id === "review") return null;
  const done: never = step;
  return done;
}

function designedReview(
  step: { dayCount: DayCount; recovery: Brief["recovery"]; priority: readonly SchedulableBucket[] },
  picks: Picks,
): Step | null {
  const made = makeBrief({
    dayCount: step.dayCount,
    recovery: step.recovery,
    priority: step.priority,
    maintain: picks.maintain.filter((bucket) => !step.priority.includes(bucket)),
  });
  if (!made.ok) return null;
  const designed = designProgram(made.brief);
  if (!designed.ok) return null;
  return { id: "review", brief: made.brief, week: designed.week };
}

function toggle(current: readonly SchedulableBucket[], bucket: SchedulableBucket): SchedulableBucket[] {
  if (current.includes(bucket)) return current.filter((item) => item !== bucket);
  return [...current, bucket];
}

function prioritySelection(brief: Brief | null): SchedulableBucket[] {
  if (!brief) return [];
  const offered = new Set<string>(PICKS.map(([bucket]) => bucket));
  return brief.priority.filter((bucket) => offered.has(bucket));
}

function maintainSelection(brief: Brief | null): SchedulableBucket[] {
  if (!brief) return [];
  const chosen = new Set<string>(brief.priority);
  return PICKS.flatMap(([bucket]) =>
    brief.emphasis[bucket] === "maintain" && !chosen.has(bucket) ? [bucket] : [],
  );
}
