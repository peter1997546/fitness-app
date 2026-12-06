import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { categoryLabel, slot, type DayCount } from "../domain/program";
import { MANUAL_SETS } from "../domain/placement";
import { useTraining } from "../state/training";
import { Choice } from "../ui/choice";
import { Field } from "../ui/field";
import {
  adjustSets,
  changeDays,
  chooseDayCount,
  dropCategory,
  forward,
  moveCategory,
  offeredCategories,
  offeredRegions,
  openCategories,
  openManual,
  openRegions,
  placeCategory,
  retreat,
  selectDay,
  showForward,
  type ManualStep,
} from "../ui/manual-flow";
import { regionLabel } from "../ui/catalog";
import { FillBoard, PeerCell, PeerRow } from "../ui/peer";
import { BorderButton, PrimaryButton, Screen } from "../ui/screen";
import { Stack } from "../ui/stack";
import { Surface } from "../ui/surface";
import { Text } from "../ui/text";

const DAY_COUNTS: readonly DayCount[] = [3, 4, 5, 6];

export default function Manual() {
  const { program, state, adoptPlan, savePlan } = useTraining();
  const [step, setStep] = useState<ManualStep>(() => openManual(program, state.plan?.week ?? null));
  const [planName, setPlanName] = useState("");
  const [planMessage, setPlanMessage] = useState<string | null>(null);
  const [needsOverwrite, setNeedsOverwrite] = useState(false);
  const prior = retreat(step);

  function storePlan(overwrite: boolean) {
    if (step.kind !== "review") return;
    const result = savePlan({
      name: planName,
      overwrite,
      plan: { brief: null, week: step.week },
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

  const dock = manualDock({
    forward: showForward(step),
    review: step.kind === "review",
    needsOverwrite,
    onForward: () => {
      const next = forward(program, step);
      if (!next) return;
      setPlanMessage(null);
      setNeedsOverwrite(false);
      setStep(next);
    },
    onAdopt: () => {
      if (step.kind !== "review") return;
      adoptPlan({ brief: null, week: step.week });
      router.replace("/");
    },
    onSave: () => storePlan(false),
    onOverwrite: () => storePlan(true),
  });

  const selected = step.kind === "board" ? step.board.days[step.dayIndex] : null;
  const regions = step.kind === "region" ? offeredRegions(program, step.board, step.dayIndex) : [];
  const categories =
    step.kind === "category" ? offeredCategories(program, step.board, step.dayIndex, step.regionId) : [];

  return (
    <Screen
      back={
        prior
          ? () => {
              setPlanMessage(null);
              setNeedsOverwrite(false);
              setStep(prior);
            }
          : true
      }
      avoidKeyboard
      dock={dock}
    >
      <Text role="largeTitle">{titleFor(step)}</Text>
      {step.kind === "board" ? (
        <Text role="body" tone="secondary">
          排的是種類。進場再選動作。
        </Text>
      ) : null}
      {step.kind === "days" ? (
        <PeerRow>
          {DAY_COUNTS.map((count) => (
            <PeerCell key={count}>
              <Choice
                label={`${count} 天`}
                selected={step.dayCount === count}
                onPress={() => setStep(chooseDayCount(step, count))}
                accessibilityLabel={`${count} 天`}
              />
            </PeerCell>
          ))}
        </PeerRow>
      ) : null}
      {step.kind === "board" ? (
        <PeerRow>
          {step.board.days.map((day, index) => (
            <PeerCell key={day.id}>
              <Choice
                label={`第${index + 1}天\n${day.label}`}
                selected={step.dayIndex === index}
                onPress={() => setStep(selectDay(step, index))}
                accessibilityLabel={`第${index + 1}天 ${day.label}`}
                testID={`manual-day-${day.id}`}
              />
            </PeerCell>
          ))}
        </PeerRow>
      ) : null}
      {step.kind === "board" && selected ? (
        <Stack gap="sm">
          {selected.blocks.map((block, index) => {
            const programSlot = slot(program, { slotId: block.slotId });
            if (!programSlot) return null;
            const categoryId = programSlot.categoryId;
            return (
              <Surface key={block.slotId}>
                <Text role="title">{categoryLabel(program, { categoryId })}</Text>
                <Text role="body" testID={`manual-sets-${categoryId}`}>
                  {`${block.sets} 組`}
                </Text>
                <PeerRow>
                  {block.sets > MANUAL_SETS.min ? (
                    <PeerCell>
                      <BorderButton
                        label="少一組"
                        testID={`manual-sets-down-${categoryId}`}
                        onPress={() => setStep(adjustSets(step, categoryId, -1))}
                      />
                    </PeerCell>
                  ) : null}
                  {block.sets < MANUAL_SETS.max ? (
                    <PeerCell>
                      <BorderButton
                        label="多一組"
                        testID={`manual-sets-up-${categoryId}`}
                        onPress={() => setStep(adjustSets(step, categoryId, 1))}
                      />
                    </PeerCell>
                  ) : null}
                  {index > 0 ? (
                    <PeerCell>
                      <BorderButton
                        label="上移"
                        testID={`manual-up-${categoryId}`}
                        onPress={() => setStep(moveCategory(step, categoryId, -1))}
                      />
                    </PeerCell>
                  ) : null}
                  {index < selected.blocks.length - 1 ? (
                    <PeerCell>
                      <BorderButton
                        label="下移"
                        testID={`manual-down-${categoryId}`}
                        onPress={() => setStep(moveCategory(step, categoryId, 1))}
                      />
                    </PeerCell>
                  ) : null}
                  <PeerCell>
                    <BorderButton
                      label="移除"
                      testID={`manual-remove-${categoryId}`}
                      onPress={() => setStep(dropCategory(step, categoryId))}
                    />
                  </PeerCell>
                </PeerRow>
              </Surface>
            );
          })}
        </Stack>
      ) : null}
      {step.kind === "board" ? (
        <BorderButton label="加入種類" testID="manual-add" onPress={() => setStep(openRegions(step))} />
      ) : null}
      {step.kind === "board" ? (
        <BorderButton label="改天數" onPress={() => setStep(changeDays(step))} />
      ) : null}
      {step.kind === "region" && regions.length === 0 ? (
        <Text role="body">這一天的種類都排了</Text>
      ) : null}
      {step.kind === "region" && regions.length > 0 ? (
        <FillBoard>
          {regions.map((region) => (
            <Surface
              key={region.id}
              fill
              testID={`manual-region-${region.id}`}
              onPress={() => setStep(openCategories(program, step, region.id))}
            >
              <Text role="title">{region.label}</Text>
            </Surface>
          ))}
        </FillBoard>
      ) : null}
      {step.kind === "category" ? (
        <PeerRow>
          {categories.map((category) => (
            <PeerCell key={category.id}>
              <Surface
                testID={`manual-category-${category.id}`}
                onPress={() => setStep(placeCategory(program, step, category.id))}
              >
                <Text role="title">{category.label}</Text>
              </Surface>
            </PeerCell>
          ))}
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

function titleFor(step: ManualStep): string {
  switch (step.kind) {
    case "days":
      return "每週幾天";
    case "board":
      return "自己排";
    case "region":
      return "加入種類";
    case "category":
      return regionLabel(step.regionId);
    case "review":
      return "這一份";
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}

function manualDock({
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
