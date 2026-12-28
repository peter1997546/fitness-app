import { createElement } from "react";

const metricsObject = {
  get insets() {
    if (globalThis.__windowMetricsNull) return { top: 0, right: 0, left: 0 };
    return (
      globalThis.__windowMetrics ?? { top: 0, right: 0, bottom: 0, left: 0 }
    );
  },
};

export const initialWindowMetrics = metricsObject;

export function syncInitialWindowMetrics() {
  globalThis.__publishedWindowMetrics = globalThis.__windowMetricsMissing
    ? null
    : metricsObject;
}

syncInitialWindowMetrics();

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
