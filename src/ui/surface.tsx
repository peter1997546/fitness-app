import type { ReactNode } from "react";
import { Pressable, View, type ViewStyle } from "react-native";
import { layout, opacity, radius, shadow, space } from "./tokens";
import { useTheme } from "./theme";

type SurfaceProps = {
  children?: ReactNode;
  onPress?: () => void;
  testID?: string;
  fill?: boolean;
};

export function Surface({
  children,
  onPress,
  testID,
  fill = false,
}: SurfaceProps) {
  const theme = useTheme();
  const box: ViewStyle = {
    backgroundColor: theme.color.surface,
    borderRadius: radius.md,
    borderWidth: onPress ? layout.line : space.none,
    borderColor: theme.color.border,
    padding: space.sm,
    gap: space.xs,
    shadowColor: theme.color.shadow,
    shadowOffset: { width: shadow.offsetX, height: shadow.offsetY },
    shadowOpacity: shadow.opacity,
    shadowRadius: shadow.radius,
    elevation: shadow.elevation,
    alignSelf: "stretch",
    flexGrow: 1,
    ...(fill
      ? {
          flex: 1,
          justifyContent: "center" as const,
          alignItems: "center" as const,
        }
      : null),
  };
  if (!onPress) {
    return (
      <View testID={testID} style={box}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => ({
        ...box,
        opacity: pressed ? opacity.pressed : opacity.rest,
      })}
    >
      {children}
    </Pressable>
  );
}
