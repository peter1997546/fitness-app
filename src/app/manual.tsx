import { useEffect, useState, type ReactNode } from "react";
import { useLocalSearchParams } from "expo-router";
import {
  categoryLabel,
  category,
  type BlockId,
  type DayCount,
  type Program,
} from "../domain/program";
import { formatReps } from "../domain/format";
import { MANUAL_SETS, repRangeFromText } from "../domain/placement";
import { boardFromSheet, sixDaySheet } from "../domain/sheet";
import type { AppState } from "../domain/session";
import { useTraining } from "../state/training";
import { blockControlKey } from "../ui/block-control";
import { Choice } from "../ui/choice";
import { Field } from "../ui/field";
import {
  adjustSets,
  changeDays,
  chooseDayCount,
  dropCategory,
  editReps,
  forward,
  moveCategory,
  offeredCategories,
  offeredRegions,
  openCategories,
  openManual,
  openRegions,
  stepForDraft,
  placeCategory,
  repDraftsReady,
  retreat,
  selectDay,
  showForward,
  type ManualStep,
} from "../ui/manual-flow";
import { regionLabel } from "../ui/catalog";
import { FillBoard, PeerCell, PeerRow } from "../ui/peer";
import { BorderButton, popRoute, PrimaryButton, Screen } from "../ui/screen";
import { Stack } from "../ui/stack";
import { Surface } from "../ui/surface";
import { Text } from "../ui/text";

const DAY_COUNTS: readonly DayCount[] = [3, 4, 5, 6];

type RepDraft = { readonly low: string; readonly high: string };

export default function Manual() {
  const params = useLocalSearchParams<{ load?: string | string[] }>();
  const loadSix = one(params.load) === "six";
  const { program, state, adoptPlan, savePlan, setDraft } = useTraining();
  const [step, setStep] = useState<ManualStep>(() =>
    initialManual(program, state, loadSix),
  );
  const [sawSix, setSawSix] = useState(loadSix);
  const [repDrafts, setRepDrafts] = useState<
    Readonly<Record<string, RepDraft>>
  >({});
  const [planName, setPlanName] = useState("");
  const [planMessage, setPlanMessage] = useState<string | null>(null);
  const [needsOverwrite, setNeedsOverwrite] = useState(false);
  if (loadSix && !sawSix) {
    setSawSix(true);
    const board = boardFromSheet(program, sixDaySheet);
    if (board) setStep(stepForDraft(board));
  }

  useEffect(() => {
    if (!loadSix) return;
    const board = boardFromSheet(program, sixDaySheet);
    if (board) setDraft(board);
  }, [loadSix, program, setDraft]);

  function publish(next: ManualStep) {
    setStep(next);
    if (next.board) setDraft(next.board);
  }

  function loadSheet() {
    const board = boardFromSheet(program, sixDaySheet);
    if (!board) return;
    setPlanMessage(null);
    setNeedsOverwrite(false);
    publish(stepForDraft(board));
  }

  function changeReps(blockId: BlockId, low: string, high: string) {
    setRepDrafts((current) => ({ ...current, [blockId]: { low, high } }));
    const reps = repRangeFromText(low, high);
    if (!reps) return;
    publish(editReps(step, blockId, reps));
  }
  const prior = retreat(step);

  function storePlan(overwrite: boolean) {
    if (step.kind !== "review") return;
    const result = savePlan({
      name: planName,
      overwrite,
      plan: { week: step.week },
    });
    if (!result.ok) {
      applySaveFailure(result.reason, setPlanMessage, setNeedsOverwrite);
      return;
    }
    popRoute();
  }

  const dock = manualDock({
    forward:
      showForward(step) &&
      (step.kind !== "board" || repDraftsReady(step.board, repDrafts)),
    review: step.kind === "review",
    needsOverwrite,
    onForward: () => {
      const next = forward(program, step);
      if (!next) return;
      setPlanMessage(null);
      setNeedsOverwrite(false);
      publish(next);
    },
    onAdopt: () => {
      if (step.kind !== "review") return;
      adoptPlan({ week: step.week });
      popRoute();
    },
    onSave: () => {
      storePlan(false);
    },
    onOverwrite: () => {
      storePlan(true);
    },
  });

  return (
    <Screen
      back={
        prior
          ? () => {
              setPlanMessage(null);
              setNeedsOverwrite(false);
              publish(prior);
            }
          : true
      }
      avoidKeyboard
      dock={dock}
    >
      <Text role="largeTitle">{titleFor(program, step)}</Text>
      <ManualBody
        program={program}
        step={step}
        repDrafts={repDrafts}
        planName={planName}
        planMessage={planMessage}
        publish={publish}
        loadSheet={loadSheet}
        changeReps={changeReps}
        onPlanName={(value) => {
          setPlanName(value);
          setPlanMessage(null);
          setNeedsOverwrite(false);
        }}
      />
    </Screen>
  );
}

function applySaveFailure(
  reason: string,
  setPlanMessage: (value: string) => void,
  setNeedsOverwrite: (value: boolean) => void,
) {
  if (reason === "empty_name") {
    setPlanMessage("請輸入課表名稱");
    return;
  }
  setPlanMessage("已有同名課表");
  setNeedsOverwrite(true);
}

function ManualBody({
  program,
  step,
  repDrafts,
  planName,
  planMessage,
  publish,
  loadSheet,
  changeReps,
  onPlanName,
}: {
  program: Program;
  step: ManualStep;
  repDrafts: Readonly<Record<string, RepDraft>>;
  planName: string;
  planMessage: string | null;
  publish: (next: ManualStep) => void;
  loadSheet: () => void;
  changeReps: (blockId: BlockId, low: string, high: string) => void;
  onPlanName: (value: string) => void;
}) {
  return (
    <>
      {step.kind === "board" ? (
        <Text role="body" tone="secondary">
          排的是種類。進場再選動作。
        </Text>
      ) : null}
      {step.kind === "days" || step.kind === "board" ? (
        <BorderButton
          label="載入六日課表"
          testID="load-six-day"
          onPress={loadSheet}
        />
      ) : null}
      {step.kind === "days" ? (
        <DayCountChoices step={step} publish={publish} />
      ) : null}
      {step.kind === "board" ? (
        <BoardEditor
          program={program}
          step={step}
          repDrafts={repDrafts}
          publish={publish}
          changeReps={changeReps}
        />
      ) : null}
      {step.kind === "region" ? (
        <RegionPicker program={program} step={step} publish={publish} />
      ) : null}
      {step.kind === "category" ? (
        <CategoryPicker program={program} step={step} publish={publish} />
      ) : null}
      {step.kind === "review" ? (
        <ReviewPanel
          program={program}
          step={step}
          planName={planName}
          planMessage={planMessage}
          onPlanName={onPlanName}
        />
      ) : null}
    </>
  );
}

function DayCountChoices({
  step,
  publish,
}: {
  step: Extract<ManualStep, { kind: "days" }>;
  publish: (next: ManualStep) => void;
}) {
  return (
    <PeerRow>
      {DAY_COUNTS.map((count) => (
        <PeerCell key={count}>
          <Choice
            label={`${String(count)} 天`}
            selected={step.dayCount === count}
            onPress={() => {
              publish(chooseDayCount(step, count));
            }}
            accessibilityLabel={`${String(count)} 天`}
          />
        </PeerCell>
      ))}
    </PeerRow>
  );
}

function BoardEditor({
  program,
  step,
  repDrafts,
  publish,
  changeReps,
}: {
  program: Program;
  step: Extract<ManualStep, { kind: "board" }>;
  repDrafts: Readonly<Record<string, RepDraft>>;
  publish: (next: ManualStep) => void;
  changeReps: (blockId: BlockId, low: string, high: string) => void;
}) {
  const selected = step.board.days[step.dayIndex] ?? null;
  return (
    <>
      <PeerRow>
        {step.board.days.map((day, index) => (
          <PeerCell key={day.id}>
            <Choice
              label={`第${String(index + 1)}天\n${day.label}`}
              selected={step.dayIndex === index}
              onPress={() => {
                publish(selectDay(step, index));
              }}
              accessibilityLabel={`第${String(index + 1)}天 ${day.label}`}
              testID={`manual-day-${day.id}`}
            />
          </PeerCell>
        ))}
      </PeerRow>
      {selected ? (
        <Stack gap="sm">
          {selected.blocks.map((block, index) => (
            <ManualBlockCard
              key={block.id}
              program={program}
              step={step}
              selectedBlocks={selected.blocks}
              block={block}
              index={index}
              blockCount={selected.blocks.length}
              repDrafts={repDrafts}
              publish={publish}
              changeReps={changeReps}
            />
          ))}
        </Stack>
      ) : null}
      <BorderButton
        label="加入種類"
        testID="manual-add"
        onPress={() => {
          publish(openRegions(step));
        }}
      />
      <BorderButton
        label="改天數"
        onPress={() => {
          publish(changeDays(step));
        }}
      />
    </>
  );
}

function ManualBlockCard({
  program,
  step,
  selectedBlocks,
  block,
  index,
  blockCount,
  repDrafts,
  publish,
  changeReps,
}: {
  program: Program;
  step: Extract<ManualStep, { kind: "board" }>;
  selectedBlocks: Extract<
    ManualStep,
    { kind: "board" }
  >["board"]["days"][number]["blocks"];
  block: Extract<
    ManualStep,
    { kind: "board" }
  >["board"]["days"][number]["blocks"][number];
  index: number;
  blockCount: number;
  repDrafts: Readonly<Record<string, RepDraft>>;
  publish: (next: ManualStep) => void;
  changeReps: (blockId: BlockId, low: string, high: string) => void;
}) {
  const found = category(program, { categoryId: block.categoryId });
  if (!found) return null;
  const controlKey = blockControlKey(selectedBlocks, block);
  const label = categoryLabel(program, { categoryId: found.id });
  const draft = repDrafts[block.id];
  const low = draft?.low ?? String(block.reps[0]);
  const high = draft?.high ?? String(block.reps[1]);
  return (
    <Surface>
      <Text role="title">{`第${String(index + 1)}個\n${label}`}</Text>
      <Text role="body" testID={`manual-sets-${controlKey}`}>
        {`${String(block.sets)} 組`}
      </Text>
      <RepFields
        index={index}
        label={label}
        blockId={block.id}
        low={low}
        high={high}
        changeReps={changeReps}
      />
      <BlockActions
        step={step}
        block={block}
        index={index}
        blockCount={blockCount}
        controlKey={controlKey}
        publish={publish}
      />
    </Surface>
  );
}

function RepFields({
  index,
  label,
  blockId,
  low,
  high,
  changeReps,
}: {
  index: number;
  label: string;
  blockId: BlockId;
  low: string;
  high: string;
  changeReps: (blockId: BlockId, low: string, high: string) => void;
}) {
  return (
    <Stack direction="row" gap="sm">
      <Stack gap="xs" grow>
        <Text role="caption">最少次數</Text>
        <Field
          accessibilityLabel={`第${String(index + 1)}個 ${label} 最少次數`}
          testID={`rep-low-${blockId}`}
          value={low}
          onChangeText={(next) => {
            changeReps(blockId, next, high);
          }}
          keyboardType="number-pad"
          maxLength={2}
        />
      </Stack>
      <Stack gap="xs" grow>
        <Text role="caption">最多次數</Text>
        <Field
          accessibilityLabel={`第${String(index + 1)}個 ${label} 最多次數`}
          testID={`rep-high-${blockId}`}
          value={high}
          onChangeText={(next) => {
            changeReps(blockId, low, next);
          }}
          keyboardType="number-pad"
          maxLength={2}
        />
      </Stack>
    </Stack>
  );
}

function BlockActions({
  step,
  block,
  index,
  blockCount,
  controlKey,
  publish,
}: {
  step: Extract<ManualStep, { kind: "board" }>;
  block: Extract<
    ManualStep,
    { kind: "board" }
  >["board"]["days"][number]["blocks"][number];
  index: number;
  blockCount: number;
  controlKey: string;
  publish: (next: ManualStep) => void;
}) {
  return (
    <PeerRow>
      {block.sets > MANUAL_SETS.min ? (
        <PeerCell>
          <BorderButton
            label="少一組"
            testID={`manual-sets-down-${controlKey}`}
            onPress={() => {
              publish(adjustSets(step, block.id, -1));
            }}
          />
        </PeerCell>
      ) : null}
      {block.sets < MANUAL_SETS.max ? (
        <PeerCell>
          <BorderButton
            label="多一組"
            testID={`manual-sets-up-${controlKey}`}
            onPress={() => {
              publish(adjustSets(step, block.id, 1));
            }}
          />
        </PeerCell>
      ) : null}
      {index > 0 ? (
        <PeerCell>
          <BorderButton
            label="上移"
            testID={`manual-up-${controlKey}`}
            onPress={() => {
              publish(moveCategory(step, block.id, -1));
            }}
          />
        </PeerCell>
      ) : null}
      {index < blockCount - 1 ? (
        <PeerCell>
          <BorderButton
            label="下移"
            testID={`manual-down-${controlKey}`}
            onPress={() => {
              publish(moveCategory(step, block.id, 1));
            }}
          />
        </PeerCell>
      ) : null}
      <PeerCell>
        <BorderButton
          label="移除"
          testID={`manual-remove-${controlKey}`}
          onPress={() => {
            publish(dropCategory(step, block.id));
          }}
        />
      </PeerCell>
    </PeerRow>
  );
}

function RegionPicker({
  program,
  step,
  publish,
}: {
  program: Program;
  step: Extract<ManualStep, { kind: "region" }>;
  publish: (next: ManualStep) => void;
}) {
  const regions = offeredRegions(program, step.board, step.dayIndex);
  if (regions.length === 0) return null;
  return (
    <FillBoard>
      {regions.map((region) => (
        <Surface
          key={region.id}
          fill
          testID={`manual-region-${region.id}`}
          onPress={() => {
            publish(openCategories(program, step, region.id));
          }}
        >
          <Text role="title">{region.label}</Text>
        </Surface>
      ))}
    </FillBoard>
  );
}

function CategoryPicker({
  program,
  step,
  publish,
}: {
  program: Program;
  step: Extract<ManualStep, { kind: "category" }>;
  publish: (next: ManualStep) => void;
}) {
  const categories = offeredCategories(
    program,
    step.board,
    step.dayIndex,
    step.regionId,
  );
  return (
    <PeerRow>
      {categories.map((item) => (
        <PeerCell key={item.id}>
          <Surface
            testID={`manual-category-${item.id}`}
            onPress={() => {
              publish(placeCategory(program, step, item.id));
            }}
          >
            <Text role="title">{item.label}</Text>
          </Surface>
        </PeerCell>
      ))}
    </PeerRow>
  );
}

function ReviewPanel({
  program,
  step,
  planName,
  planMessage,
  onPlanName,
}: {
  program: Program;
  step: Extract<ManualStep, { kind: "review" }>;
  planName: string;
  planMessage: string | null;
  onPlanName: (value: string) => void;
}) {
  return (
    <>
      <PeerRow>
        {step.week.days.map((dayPlan, index) => (
          <PeerCell key={dayPlan.id}>
            <Surface>
              <Text role="title">{`第${String(index + 1)}天\n${dayPlan.label}`}</Text>
              {dayPlan.blocks.map((block) => (
                <ReviewBlock key={block.id} program={program} block={block} />
              ))}
            </Surface>
          </PeerCell>
        ))}
      </PeerRow>
      <Text role="body" tone="secondary">
        已存的課表會留著
      </Text>
      <Field
        value={planName}
        onChangeText={onPlanName}
        placeholder="請輸入課表名稱"
      />
      {planMessage ? <Text role="body">{planMessage}</Text> : null}
    </>
  );
}

function ReviewBlock({
  program,
  block,
}: {
  program: Program;
  block: Extract<
    ManualStep,
    { kind: "review" }
  >["week"]["days"][number]["blocks"][number];
}) {
  const found = category(program, { categoryId: block.categoryId });
  if (!found) return null;
  return (
    <Text role="body">
      {categoryLabel(program, { categoryId: found.id })} {block.sets} 組{" "}
      {formatReps(block.reps)}
    </Text>
  );
}

function initialManual(
  program: Program,
  state: AppState,
  loadSix: boolean,
): ManualStep {
  if (loadSix) {
    const board = boardFromSheet(program, sixDaySheet);
    if (board) return stepForDraft(board);
  }
  if (state.draft) return stepForDraft(state.draft);
  return openManual(program, state.plan?.week ?? null);
}

function one(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}

function titleFor(program: Program, step: ManualStep): string {
  switch (step.kind) {
    case "days":
      return "每週幾天";
    case "board":
      return "自己排";
    case "region":
      return "加入種類";
    case "category":
      return regionLabel(program, step.regionId);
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
      {review && needsOverwrite ? (
        <PrimaryButton label="覆蓋" onPress={onOverwrite} />
      ) : null}
    </>
  );
}
