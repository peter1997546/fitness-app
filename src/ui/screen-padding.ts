import { space } from "./tokens";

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

export function screenPadding(input: ScreenPaddingInput): ScreenPadding {
  const contentPad = space.md;
  if (input.hasDock) {
    return {
      hasDock: true,
      scrollPaddingBottom: contentPad,
      dockPaddingBottom: contentPad,
    };
  }
  return {
    hasDock: false,
    scrollPaddingBottom: contentPad,
  };
}
