import { registerHooks } from "node:module";

const root = new URL("./mocks/", import.meta.url);
/** @type {Record<string, string>} */
const mocks = {
  "react-native": new URL("react-native.mjs", root).href,
  "react-native-safe-area-context": new URL("safe-area.mjs", root).href,
  "react-native-gesture-handler": new URL("gesture-handler.mjs", root).href,
  "expo-router": new URL("expo-router.mjs", root).href,
  "expo-file-system": new URL("expo-file-system.mjs", root).href,
  "expo-document-picker": new URL("expo-document-picker.mjs", root).href,
  "expo-image-picker": new URL("expo-image-picker.mjs", root).href,
  "expo-status-bar": new URL("expo-status-bar.mjs", root).href,
  "expo-splash-screen": new URL("expo-splash-screen.mjs", root).href,
  "@react-native-async-storage/async-storage": new URL(
    "async-storage.mjs",
    root,
  ).href,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    const mock = mocks[specifier];
    if (mock) return { url: mock, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
