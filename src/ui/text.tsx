import type { ReactNode } from "react";
import { Platform, Text as NativeText } from "react-native";
import { fontFamily, typeRole, type TypeRoleName } from "./tokens";
import { useTheme } from "./theme";

export type TextTone = "primary" | "secondary" | "accent" | "onAccent";

const toneColor = {
  primary: "text",
  secondary: "textMuted",
  accent: "accent",
  onAccent: "onAccent",
} satisfies Record<TextTone, "text" | "textMuted" | "accent" | "onAccent">;

type TextProps = {
  role: TypeRoleName;
  tone?: TextTone;
  children: ReactNode;
  testID?: string;
};

export function Text({ role, tone = "primary", children, testID }: TextProps) {
  const theme = useTheme();
  return (
    <NativeText
      testID={testID}
      style={{
        ...typeRole[role],
        color: theme.color[toneColor[tone]],
        ...(Platform.OS === "web"
          ? { fontFamily: `${fontFamily.cjk}, System` }
          : {}),
      }}
    >
      {children}
    </NativeText>
  );
}
