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

function reservedBottom(reportedBottom: number): number {
  return Math.max(reportedBottom, NAVIGATION_BAR);
}

export function screenPadding(input: ScreenPaddingInput): ScreenPadding {
  const contentPad = space.md;
  const bottom = reservedBottom(input.reportedBottom);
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
