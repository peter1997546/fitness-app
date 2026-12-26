import { createElement } from "react";

/** @type {unknown[][]} */
const calls = [];

export const router = {
  /** @param {unknown} href */
  push(href) {
    calls.push(["push", href]);
  },
  back() {
    calls.push(["back"]);
  },
  /** @param {unknown} href */
  replace(href) {
    calls.push(["replace", href]);
  },
  canGoBack() {
    return Boolean(globalThis.__canGoBack);
  },
};

export function useLocalSearchParams() {
  return globalThis.__routeParams ?? {};
}

/** @param {{ children?: import("react").ReactNode }} props */
export function Stack(props) {
  return createElement("Stack", props, props.children);
}

export function routerCalls() {
  return calls.slice();
}

export function resetRouter() {
  calls.length = 0;
  globalThis.__routeParams = {};
  globalThis.__canGoBack = false;
}
