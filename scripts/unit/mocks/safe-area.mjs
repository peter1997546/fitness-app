import { createElement } from "react";

export const initialWindowMetrics = {
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
};

export function useSafeAreaInsets() {
  return (
    globalThis.__safeAreaInsets ?? { top: 0, right: 0, bottom: 0, left: 0 }
  );
}

/** @param {{ children?: import("react").ReactNode }} props */
export function SafeAreaView(props) {
  return createElement("SafeAreaView", props, props.children);
}

/** @param {{ children?: import("react").ReactNode }} props */
export function SafeAreaProvider(props) {
  return createElement("SafeAreaProvider", props, props.children);
}
