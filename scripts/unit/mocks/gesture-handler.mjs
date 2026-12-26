import { createElement } from "react";

/** @param {{ children?: import("react").ReactNode }} props */
export function GestureHandlerRootView(props) {
  return createElement("GestureHandlerRootView", props, props.children);
}
