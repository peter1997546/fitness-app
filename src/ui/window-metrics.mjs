import { initialWindowMetrics } from "react-native-safe-area-context";

export function readInitialWindowMetrics() {
  if ("__publishedWindowMetrics" in globalThis) {
    return globalThis.__publishedWindowMetrics;
  }
  return initialWindowMetrics;
}
