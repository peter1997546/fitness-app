import { Pressable } from "react-native";
import { layout, opacity, radius, space } from "./tokens";
import { Stack } from "./stack";
import { Text, type TextTone } from "./text";
import { useTheme } from "./theme";

type ChoiceProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel: string;
  testID?: string;
};

export function Choice({
  label,
  selected,
  onPress,
  accessibilityLabel,
  testID,
}: ChoiceProps) {
  const theme = useTheme();
  const tone: TextTone = selected ? "onAccent" : "primary";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      aria-selected={selected}
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => ({
        alignSelf: "stretch",
        minHeight: layout.minTouch,
        borderRadius: radius.pill,
        borderWidth: selected ? space.none : layout.line,
        borderColor: theme.color.border,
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
