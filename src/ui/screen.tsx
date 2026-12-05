import { router } from "expo-router";
import type { ReactNode } from "react";
import { Dimensions, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { screenPadding, type ScreenPlatform } from "./screen-padding";
import { layout, opacity, radius, space } from "./tokens";
import { Text } from "./text";
import { useTheme } from "./theme";

const FRAME_EDGES = ["top", "right", "left"] as const;

export function Screen({
  children,
  back,
  avoidKeyboard,
  testID,
  dock,
}: {
  children?: ReactNode;
  back?: true | (() => void);
  avoidKeyboard?: boolean;
  testID?: string;
  dock?: ReactNode;
}) {
  const theme = useTheme();
  const padding = screenPadding({
    reportedBottom: useSafeAreaInsets().bottom,
    platform: screenPlatform(Platform.OS),
    screenHeight: Dimensions.get("screen").height,
    windowHeight: Dimensions.get("window").height,
    hasDock: dock != null,
  });
  const scroll = (
    <ScrollView
      style={{ flex: 1, minHeight: layout.flexMin }}
      contentContainerStyle={{
        flexGrow: 1,
        paddingTop: space.md,
        paddingHorizontal: space.md,
        paddingBottom: padding.scrollPaddingBottom,
        gap: space.md,
      }}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
  const body = (
    <View style={{ flex: 1, minHeight: layout.flexMin }}>
      {back ? (
        <View
          style={{
            paddingHorizontal: space.md,
            borderBottomWidth: layout.line,
            borderBottomColor: theme.color.border,
          }}
        >
          <Pressable
            accessibilityRole="button"
            testID="screen-back"
            onPress={typeof back === "function" ? back : goBack}
            style={{ alignSelf: "flex-start", minHeight: layout.minTouch, justifyContent: "center" }}
          >
            <Text role="control" tone="accent">
              返回
            </Text>
          </Pressable>
        </View>
      ) : null}
      {scroll}
      {padding.hasDock ? (
        <View
          testID="screen-dock"
          style={{
            paddingHorizontal: space.md,
            paddingTop: space.sm,
            paddingBottom: padding.dockPaddingBottom,
            gap: space.sm,
            borderTopWidth: layout.line,
            borderTopColor: theme.color.border,
            backgroundColor: theme.color.canvas,
          }}
        >
          {dock}
        </View>
      ) : null}
    </View>
  );
  const fill = { flex: 1, backgroundColor: theme.color.canvas };
  return (
    <SafeAreaView style={fill} testID={testID} edges={FRAME_EDGES}>
      {avoidKeyboard ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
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
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: layout.minTouch,
        backgroundColor: theme.color.accent,
        borderRadius: radius.md,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: space.md,
        alignSelf: "stretch",
        opacity: pressed ? opacity.pressed : opacity.rest,
      })}
    >
      <Text role="control" tone="onAccent">
        {label}
      </Text>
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
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: layout.minTouch,
        backgroundColor: theme.color.surface,
        borderRadius: radius.md,
        borderWidth: layout.line,
        borderColor: theme.color.border,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: space.md,
        alignSelf: "stretch",
        opacity: pressed ? opacity.pressed : opacity.rest,
      })}
    >
      <Text role="control" tone="primary">
        {label}
      </Text>
    </Pressable>
  );
}

function screenPlatform(os: string): ScreenPlatform {
  if (os === "android" || os === "ios" || os === "web") return os;
  return "other";
}

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}
