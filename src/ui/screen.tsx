import { router } from "expo-router";
import { type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { theme } from "./theme";

export function Screen({
  children,
  back,
  avoidKeyboard,
  testID,
}: {
  children?: ReactNode;
  back?: boolean;
  avoidKeyboard?: boolean;
  testID?: string;
}) {
  const body = (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {back ? (
        <Pressable accessibilityRole="button" onPress={goBack} style={styles.back}>
          <Text style={styles.backText}>返回</Text>
        </Pressable>
      ) : null}
      {children}
    </ScrollView>
  );
  return (
    <SafeAreaView style={styles.fill} testID={testID}>
      {avoidKeyboard ? (
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          {body}
        </KeyboardAvoidingView>
      ) : (
        body
      )}
    </SafeAreaView>
  );
}

export function PrimaryButton({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [styles.primary, pressed ? styles.pressed : null]}
    >
      <Text style={styles.primaryText}>{label}</Text>
    </Pressable>
  );
}

export function BorderButton({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [styles.border, pressed ? styles.pressed : null]}
    >
      <Text style={styles.borderText}>{label}</Text>
    </Pressable>
  );
}

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: theme.background,
  },
  content: {
    padding: 20,
    gap: 16,
  },
  back: {
    alignSelf: "flex-start",
    minHeight: 44,
    justifyContent: "center",
  },
  backText: {
    color: theme.accent,
    fontSize: 18,
    fontWeight: "700",
  },
  primary: {
    minHeight: theme.button,
    backgroundColor: theme.accent,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  primaryText: {
    color: theme.background,
    fontSize: 18,
    fontWeight: "700",
  },
  border: {
    minHeight: theme.button,
    backgroundColor: theme.background,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.line,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  borderText: {
    color: theme.ink,
    fontSize: 18,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.85,
  },
});
