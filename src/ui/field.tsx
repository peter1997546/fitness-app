import { Platform, TextInput, type TextInputProps } from "react-native";
import { fontFamily, layout, radius, space, typeRole } from "./tokens";
import { useTheme } from "./theme";

export function Field(props: TextInputProps) {
  const theme = useTheme();
  return (
    <TextInput
      placeholderTextColor={theme.color.textMuted}
      {...props}
      style={{
        minHeight: layout.minTouch,
        borderWidth: layout.line,
        borderColor: theme.color.border,
        borderRadius: radius.md,
        paddingHorizontal: space.sm,
        backgroundColor: theme.color.surface,
        color: theme.color.text,
        ...typeRole.input,
        ...(Platform.OS === "web"
          ? { fontFamily: `${fontFamily.cjk}, System` }
          : {}),
      }}
    />
  );
}
