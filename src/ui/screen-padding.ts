import { space } from "./tokens";

const ANDROID_NAVIGATION_BAR = 48;

export type ScreenPlatform = "android" | "ios" | "web" | "other";

export type ScreenPaddingInput = {
  readonly reportedBottom: number;
  readonly platform: ScreenPlatform;
  readonly screenHeight: number;
  readonly windowHeight: number;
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
  if (input.reportedBottom > 0) return input.reportedBottom;
  if (input.platform !== "android") return 0;
  const covered = input.screenHeight - input.windowHeight;
  if (covered >= ANDROID_NAVIGATION_BAR) return 0;
  return ANDROID_NAVIGATION_BAR;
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
