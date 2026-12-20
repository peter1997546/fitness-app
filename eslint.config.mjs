import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/.expo/**",
      "**/dist/**",
      "scripts/fixtures/**",
      ".cursor/agents/**",
      ".cursor/cloud-agent/**",
      ".cursor/docs/**",
      ".cursor/hooks/**",
      ".cursor/rules/**",
      ".cursor/skills/!(verify-fitness-app|verify-training-save)/**",
      ".cursor/skills/verify-fitness-app/!(scripts)/**",
      ".cursor/skills/verify-training-save/!(scripts)/**",
    ],
  },
  js.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    ignores: [".cursor/skills/verify-training-save/scripts/**"],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: [".cursor/skills/verify-training-save/scripts/**/*.ts"],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        project: "./tsconfig.scripts.json",
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ["**/*.{js,mjs,cjs}"],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
  },
  {
    files: ["**/*.{ts,tsx,js,mjs,cjs}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
  {
    files: ["plugins/**/*.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: globals.node,
    },
  },
  {
    files: [
      "scripts/unit/render.ts",
      "src/state/training.test.tsx",
      "src/ui/widgets.test.tsx",
    ],
    rules: {
      "@typescript-eslint/no-deprecated": "off",
    },
  },
);
