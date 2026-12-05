import type { ReactNode } from "react";
import { Pressable, View, type ViewStyle } from "react-native";
import { opacity, radius, shadow, space } from "./tokens";
import { useTheme } from "./theme";

type SurfaceProps = {
  children?: ReactNode;
  onPress?: () => void;
  testID?: string;
};

export function Surface({ children, onPress, testID }: SurfaceProps) {
  const theme = useTheme();
  const box: ViewStyle = {
    backgroundColor: theme.color.surface,
    borderRadius: radius.md,
    padding: space.md,
    gap: space.xs,
    shadowColor: theme.color.shadow,
    shadowOffset: { width: shadow.offsetX, height: shadow.offsetY },
    shadowOpacity: shadow.opacity,
    shadowRadius: shadow.radius,
    elevation: shadow.elevation,
    alignSelf: "stretch",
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
