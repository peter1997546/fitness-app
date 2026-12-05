import type { ReactNode } from "react";
import { View } from "react-native";
import { layout, space } from "./tokens";

export function PeerRow({ children }: { children?: ReactNode }) {
  return (
    <View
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
      <View style={{ alignSelf: "stretch", alignItems: "stretch", width: "100%" }}>{children}</View>
    </View>
  );
}
