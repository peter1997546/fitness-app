import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "playwright") {
      throw new Error("playwright missing");
    }
    return nextResolve(specifier, context);
  },
});
