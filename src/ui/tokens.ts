export type HexColor = string & { readonly __brand: "HexColor" };

const hexPattern = /^#[0-9A-Fa-f]{6}$/;

export function isHexColor(value: string): value is HexColor {
  return hexPattern.test(value);
}

export function hex(value: string): HexColor {
  if (!isHexColor(value)) {
    throw new Error(`Invalid hex color: ${value}`);
  }
  return value;
}

export type Theme = {
  appearance: "light" | "dark";
  color: {
    canvas: HexColor;
    surface: HexColor;
    text: HexColor;
    textMuted: HexColor;
    accent: HexColor;
    onAccent: HexColor;
    border: HexColor;
    shadow: HexColor;
  };
};

export const lightTheme = {
  appearance: "light",
  color: {
    canvas: hex("#F2F2F7"),
    surface: hex("#FFFFFF"),
    text: hex("#000000"),
    textMuted: hex("#636366"),
    accent: hex("#1F6B4A"),
    onAccent: hex("#FFFFFF"),
    border: hex("#86868B"),
    shadow: hex("#000000"),
  },
} satisfies Theme;

export const darkTheme = {
  appearance: "dark",
  color: {
    canvas: hex("#000000"),
    surface: hex("#1C1C1E"),
    text: hex("#FFFFFF"),
    textMuted: hex("#98989F"),
    accent: hex("#30D158"),
    onAccent: hex("#000000"),
    border: hex("#8E8E93"),
    shadow: hex("#000000"),
  },
} satisfies Theme;

export const space = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
} satisfies Record<"none" | "xs" | "sm" | "md" | "lg", number>;

export type SpaceKey = keyof typeof space;

export const radius = {
  md: 12,
  pill: 999,
} satisfies Record<"md" | "pill", number>;

type TypeRoleStyle = {
  fontSize: number;
  fontWeight: "400" | "600";
  letterSpacing: number;
};

export const typeRole = {
  largeTitle: { fontSize: 34, fontWeight: "400", letterSpacing: -0.4 },
  title: { fontSize: 22, fontWeight: "600", letterSpacing: -0.3 },
  body: { fontSize: 17, fontWeight: "400", letterSpacing: -0.4 },
  caption: { fontSize: 13, fontWeight: "400", letterSpacing: 0 },
  control: { fontSize: 17, fontWeight: "600", letterSpacing: -0.4 },
  input: { fontSize: 22, fontWeight: "600", letterSpacing: -0.3 },
} satisfies Record<
  "largeTitle" | "title" | "body" | "caption" | "control" | "input",
  TypeRoleStyle
>;

export type TypeRoleName = keyof typeof typeRole;

export const fontFamily = {
  cjk: "Droid Sans Fallback",
} satisfies { cjk: string };

export const layout = {
  minTouch: 44,
  line: 1,
  peerFlexBasis: "47%",
  flexMin: 0,
} satisfies {
  minTouch: number;
  line: number;
  peerFlexBasis: "47%";
  flexMin: number;
};

export const shadow = {
  offsetX: 0,
  offsetY: 2,
  opacity: 0.06,
  radius: 8,
  elevation: 2,
} satisfies {
  offsetX: number;
  offsetY: number;
  opacity: number;
  radius: number;
  elevation: number;
};

export const opacity = {
  rest: 1,
  pressed: 0.72,
} satisfies { rest: number; pressed: number };
