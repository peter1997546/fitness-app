import { createElement, forwardRef } from "react";

/** @param {string} name */
function host(name) {
  const Comp = forwardRef(function MockHost(props, ref) {
    const { children, style, ...rest } =
      /** @type {{ children?: unknown, style?: unknown }} */ (props);
    const resolved =
      typeof style === "function"
        ? (style({ pressed: true }), style({ pressed: false }))
        : style;
    const kids =
      typeof children === "function" ? children({ pressed: false }) : children;
    return createElement(name, { ...rest, style: resolved, ref }, kids);
  });
  Comp.displayName = name;
  return Comp;
}

export const View = host("View");
export const Text = host("Text");
export const ScrollView = host("ScrollView");
export const TextInput = host("TextInput");
export const KeyboardAvoidingView = host("KeyboardAvoidingView");
export const Pressable = host("Pressable");

export const Image = Object.assign(host("Image"), {
  /**
   * @param {unknown} _uri
   * @param {(width: number, height: number) => void} success
   * @param {(() => void) | undefined} failure
   */
  getSize(_uri, success, failure) {
    const finish = () => {
      if (globalThis.__imageSize === "fail") {
        failure?.();
        return;
      }
      const size = globalThis.__imageSize ?? { width: 120, height: 360 };
      success(size.width, size.height);
    };
    if (globalThis.__imageSizeDelay) {
      globalThis.__imageSizePending = finish;
      return;
    }
    finish();
  },
});

export const Platform = {
  get OS() {
    return globalThis.__platformOS ?? "web";
  },
};

export function useColorScheme() {
  return globalThis.__colorScheme ?? "light";
}
