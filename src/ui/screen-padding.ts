import { space } from "./tokens";

const NAVIGATION_BAR = 48;

export type ScreenPaddingInput = {
  readonly reportedBottom: number;
  readonly startupBottom?: number;
  readonly hasDock: boolean;
};

export type ScreenPadding =
  | {
      readonly hasDock: true;
      readonly scrollPaddingBottom: number;
      readonly dockPaddingBottom: number;
    }
  | {
      readonly hasDock: false;
      readonly scrollPaddingBottom: number;
    };

function reservedBottom(input: ScreenPaddingInput): number {
  return Math.max(
    input.reportedBottom,
    input.startupBottom ?? 0,
    NAVIGATION_BAR,
  );
}

export function screenPadding(input: ScreenPaddingInput): ScreenPadding {
  const contentPad = space.md;
  const bottom = reservedBottom(input);
  if (input.hasDock) {
    return {
      hasDock: true,
      scrollPaddingBottom: contentPad,
      dockPaddingBottom: contentPad + bottom,
    };
  }
  return {
    hasDock: false,
    scrollPaddingBottom: contentPad + bottom,
  };
}
