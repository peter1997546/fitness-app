import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import type { Brief, SchedulableBucket } from "../domain/design";
import { categoryLabel, slot, type DayCount } from "../domain/program";
import { useTraining } from "../state/training";
import { Choice } from "../ui/choice";
import { Field } from "../ui/field";
import { PeerCell, PeerRow } from "../ui/peer";
import {
  advance,
  maintainSelection,
  muscleChoices,
  offSelection,
  prioritySelection,
  recoveryBlocked,
  retreat,
  showForward,
  type SchedulePicks,
  type ScheduleStep,
} from "../ui/schedule-flow";
import { BorderButton, PrimaryButton, Screen } from "../ui/screen";
import { Surface } from "../ui/surface";
import { Text } from "../ui/text";

const DAY_COUNTS: readonly DayCount[] = [3, 4, 5, 6];

export default function Schedule() {
  const { program, state, adoptPlan, savePlan } = useTraining();
  const saved = state.plan?.brief ?? null;
  const [step, setStep] = useState<ScheduleStep>({ kind: "days" });
  const [dayCount, setDayCount] = useState<DayCount | null>(saved?.dayCount ?? null);
  const [recovery, setRecovery] = useState<Brief["recovery"] | null>(saved?.recovery ?? null);
  const [priority, setPriority] = useState<readonly SchedulableBucket[]>(prioritySelection(saved));
  const [maintain, setMaintain] = useState<readonly SchedulableBucket[]>(maintainSelection(saved));
  const [off, setOff] = useState<readonly SchedulableBucket[]>(offSelection(saved));
  const picks: SchedulePicks = { dayCount, recovery, priority, maintain, off };
  const [planName, setPlanName] = useState("");
  const [planMessage, setPlanMessage] = useState<string | null>(null);
  const [needsOverwrite, setNeedsOverwrite] = useState(false);

  function storePlan(overwrite: boolean) {
    if (step.kind !== "review") return;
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
  const blocked = recoveryBlocked(step, picks);
  const forward = showForward(step, picks);
  const choosingPriority = step.kind === "priority_upper" || step.kind === "priority_lower";
  const choosingMaintain = step.kind === "maintain_upper" || step.kind === "maintain_lower";
  const choosingOff = step.kind === "off_upper" || step.kind === "off_lower";
  const dock = scheduleDock({
    forward,
    review: step.kind === "review",
    needsOverwrite,
    onForward: () => {
      const next = advance(step, picks);
      if (next) setStep(next);
    },
    onAdopt: () => {
      if (step.kind !== "review") return;
      adoptPlan({ brief: step.brief, week: step.week });
      router.replace("/");
    },
    onSave: () => storePlan(false),
    onOverwrite: () => storePlan(true),
  });

  return (
    <Screen back={prior ? () => setStep(prior) : true} avoidKeyboard dock={dock}>
      <Text role="largeTitle">{titleFor(step)}</Text>
      {choosingPriority ? (
        <Text role="body" tone="secondary">
          選這週要先長大的部位。可以不選。
        </Text>
      ) : null}
      {choosingMaintain ? (
        <Text role="body" tone="secondary">
          這些部位用保住尺寸的組數。可以不選。
        </Text>
      ) : null}
      {choosingOff ? (
        <Text role="body" tone="secondary">
          這些部位不排直接組。可以不選。
        </Text>
      ) : null}
      {step.kind === "days" ? (
        <PeerRow>
          {DAY_COUNTS.map((count) => (
            <PeerCell key={count}>
              <Choice
                label={`${count} 天`}
                selected={dayCount === count}
                onPress={() => setDayCount(count)}
                accessibilityLabel={`${count} 天`}
              />
            </PeerCell>
          ))}
        </PeerRow>
      ) : null}
      {step.kind === "recovery" ? (
        <PeerRow>
          <PeerCell>
            <Choice
              label="普通"
              selected={recovery === "ordinary"}
              onPress={() => setRecovery("ordinary")}
              accessibilityLabel="普通"
            />
          </PeerCell>
          <PeerCell>
            <Choice
              label="好"
              selected={recovery === "good"}
              onPress={() => setRecovery("good")}
              accessibilityLabel="好"
            />
          </PeerCell>
        </PeerRow>
      ) : null}
      {choosingPriority || choosingMaintain || choosingOff ? (
        <PeerRow>
          {muscleChoices(step).map((item) => {
            const selected = choosingPriority
              ? priority.includes(item.bucket)
              : choosingMaintain
                ? maintain.includes(item.bucket)
                : off.includes(item.bucket);
            return (
              <PeerCell key={item.bucket}>
                <Choice
                  label={item.label}
                  selected={selected}
                  onPress={() => {
                    if (choosingPriority) {
                      setPriority((current) => toggle(current, item.bucket));
                      setMaintain((current) => current.filter((bucket) => bucket !== item.bucket));
                      setOff((current) => current.filter((bucket) => bucket !== item.bucket));
                    } else if (choosingMaintain) {
                      setMaintain((current) => toggle(current, item.bucket));
                      setOff((current) => current.filter((bucket) => bucket !== item.bucket));
                    } else {
                      setOff((current) => toggle(current, item.bucket));
                    }
                  }}
                  accessibilityLabel={item.label}
                />
              </PeerCell>
            );
          })}
        </PeerRow>
      ) : null}
      {step.kind === "review" ? (
        <PeerRow>
          {step.week.days.map((dayPlan, index) => (
            <PeerCell key={dayPlan.id}>
              <Surface>
                <Text role="title">{`第${index + 1}天\n${dayPlan.label}`}</Text>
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
            </PeerCell>
          ))}
        </PeerRow>
      ) : null}
      {blocked ? <Text role="body">5 天和 6 天要恢復好。</Text> : null}
      {step.kind === "review" ? (
        <Text role="body" tone="secondary">
          已存的課表會留著
        </Text>
      ) : null}
      {step.kind === "review" ? (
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
      {step.kind === "review" && planMessage ? <Text role="body">{planMessage}</Text> : null}
    </Screen>
  );
}

function scheduleDock({
  forward,
  review,
  needsOverwrite,
  onForward,
  onAdopt,
  onSave,
  onOverwrite,
}: {
  forward: boolean;
  review: boolean;
  needsOverwrite: boolean;
  onForward: () => void;
  onAdopt: () => void;
  onSave: () => void;
  onOverwrite: () => void;
}): ReactNode {
  if (!forward && !review) return undefined;
  return (
    <>
      {forward ? <PrimaryButton label="下一步" onPress={onForward} /> : null}
      {review ? (
        <PeerRow>
          <PeerCell>
            <PrimaryButton label="使用這份課表" onPress={onAdopt} />
          </PeerCell>
          <PeerCell>
            <BorderButton label="儲存課表" onPress={onSave} />
          </PeerCell>
        </PeerRow>
      ) : null}
      {review && needsOverwrite ? <PrimaryButton label="覆蓋" onPress={onOverwrite} /> : null}
    </>
  );
}

function titleFor(step: ScheduleStep): string {
  switch (step.kind) {
    case "days":
      return "每週幾天";
    case "recovery":
      return "恢復";
    case "priority_upper":
      return "優先 · 上半身";
    case "priority_lower":
      return "優先 · 下半身";
    case "maintain_upper":
      return "維持 · 上半身";
    case "maintain_lower":
      return "維持 · 下半身";
    case "off_upper":
      return "不練 · 上半身";
    case "off_lower":
      return "不練 · 下半身";
    case "review":
      return "這一份";
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}

function toggle(current: readonly SchedulableBucket[], bucket: SchedulableBucket): SchedulableBucket[] {
  if (current.includes(bucket)) return current.filter((item) => item !== bucket);
  return [...current, bucket];
}
