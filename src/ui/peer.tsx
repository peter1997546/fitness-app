import { Children, type ReactNode } from "react";
import { View } from "react-native";
import { layout, space } from "./tokens";

export function PeerRow({
  children,
  testID,
}: {
  children?: ReactNode;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "stretch",
        alignSelf: "stretch",
        width: "100%",
        gap: space.sm,
      }}
    >
      {children}
    </View>
  );
}

export function PeerCell({ children }: { children?: ReactNode }) {
  return (
    <View
      style={{
        width: layout.peerFlexBasis,
        maxWidth: layout.peerFlexBasis,
        flexBasis: layout.peerFlexBasis,
        flexGrow: 0,
        flexShrink: 1,
        alignItems: "stretch",
      }}
    >
      <View
        style={{
          flex: 1,
          alignSelf: "stretch",
          alignItems: "stretch",
          width: "100%",
        }}
      >
        {children}
      </View>
    </View>
  );
}

export function FillBoard({ children }: { children?: ReactNode }) {
  const items = Children.toArray(children);
  const rows: ReactNode[][] = [];
  for (let index = 0; index < items.length; index += 2) {
    rows.push(items.slice(index, index + 2));
  }
  return (
    <View style={{ flex: 1, gap: space.sm, alignSelf: "stretch" }}>
      {rows.map((row, rowIndex) => (
        <View
          key={rowIndex}
          style={{ flex: 1, flexDirection: "row", gap: space.sm }}
        >
          {row.map((child, childIndex) => (
            <View key={childIndex} style={{ flex: 1, alignSelf: "stretch" }}>
              {child}
            </View>
          ))}
          {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </View>
  );
}
