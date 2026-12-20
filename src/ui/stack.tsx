import type { ReactNode } from "react";
import { View } from "react-native";
import { space, type SpaceKey } from "./tokens";

type StackAlign = "stretch" | "center";

type StackBase = {
  gap: SpaceKey;
  children?: ReactNode;
  testID?: string;
  grow?: boolean;
};

type ColumnStackProps = StackBase & {
  direction?: "column";
  align?: StackAlign;
};

type RowStackProps = StackBase & {
  direction: "row";
};

type StackProps = ColumnStackProps | RowStackProps;

export function Stack(props: StackProps) {
  const alignItems =
    props.direction === "row" ? "stretch" : (props.align ?? "stretch");
  return (
    <View
      testID={props.testID}
      style={{
        flexDirection: props.direction ?? "column",
        gap: space[props.gap],
        alignItems,
        alignSelf: "stretch",
        width: "100%",
        ...(props.grow ? { flex: 1 } : null),
      }}
    >
      {props.children}
    </View>
  );
}
