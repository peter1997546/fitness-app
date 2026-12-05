import { Pressable } from "react-native";
import { layout, opacity, radius } from "./tokens";
import { Stack } from "./stack";
import { Text, type TextTone } from "./text";
import { useTheme } from "./theme";

type ChoiceProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel: string;
  grow?: boolean;
};

export function Choice({ label, selected, onPress, accessibilityLabel, grow = false }: ChoiceProps) {
  const theme = useTheme();
  const tone: TextTone = selected ? "onAccent" : "primary";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      aria-selected={selected}
      onPress={onPress}
      style={({ pressed }) => ({
        ...(grow ? { flex: 1 } : { alignSelf: "stretch" }),
        minHeight: layout.minTouch,
        borderRadius: radius.pill,
        backgroundColor: selected ? theme.color.accent : theme.color.surface,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? opacity.pressed : opacity.rest,
      })}
    >
      <Stack gap="none" align="center">
        <Text role="control" tone={tone}>
          {label}
        </Text>
      </Stack>
    </Pressable>
  );
}
