import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

test("the Android theme does not enforce navigation bar contrast", () => {
  const app = JSON.parse(readFileSync(join(repoRoot, "app.json"), "utf8"));
  const plugins = app.expo.plugins.map(
    (/** @type {string | [string, ...unknown[]]} */ plugin) =>
      Array.isArray(plugin) ? plugin[0] : plugin,
  );
  assert.ok(plugins.includes("./plugins/with-navigation-contrast.js"));

  const plugin = require(join(repoRoot, "plugins/with-navigation-contrast.js"));
  const { disableNavigationBarContrast } =
    /** @type {{
     *   disableNavigationBarContrast: (
     *     styles: import("@expo/config-plugins").AndroidConfig.Resources.ResourceXML,
     *   ) => import("@expo/config-plugins").AndroidConfig.Resources.ResourceXML,
     * }} */ (plugin);
  /** @type {import("@expo/config-plugins").AndroidConfig.Resources.ResourceXML} */
  const styles = {
    resources: {
      style: [
        {
          $: {
            name: "AppTheme",
            parent: "Theme.AppCompat.DayNight.NoActionBar",
          },
          item: [
            {
              $: { name: "android:editTextBackground" },
              _: "@drawable/rn_edit_text_material",
            },
          ],
        },
      ],
    },
  };
  const next = disableNavigationBarContrast(styles);
  const items =
    next.resources.style?.find(
      (/** @type {{ $: { name: string } }} */ style) =>
        style.$.name === "AppTheme",
    )?.item ?? [];
  const contrast = items.find(
    (/** @type {{ $: { name: string }, _: string }} */ item) =>
      item.$.name === "android:enforceNavigationBarContrast",
  );
  assert.equal(contrast?._, "false");
  assert.equal(
    items.find(
      (/** @type {{ $: { name: string }, _: string }} */ item) =>
        item.$.name === "android:editTextBackground",
    )?._,
    "@drawable/rn_edit_text_material",
  );
});

test("the Expo plugin writes navigation bar contrast off in Android styles", async () => {
  const plugin =
    /** @type {(config: { name: string, slug: string }) => { mods?: unknown }} */ (
      require(join(repoRoot, "plugins/with-navigation-contrast.js"))
    );
  const { compileModsAsync } = require("@expo/config-plugins");
  const projectRoot = mkdtempSync(join(tmpdir(), "nav-contrast-"));
  const stylesPath = join(
    projectRoot,
    "android",
    "app",
    "src",
    "main",
    "res",
    "values",
    "styles.xml",
  );
  mkdirSync(dirname(stylesPath), { recursive: true });
  writeFileSync(
    stylesPath,
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">
    <item name="android:editTextBackground">@drawable/rn_edit_text_material</item>
  </style>
</resources>
`,
  );
  const next = /** @type {import("@expo/config-plugins").ExportedConfig} */ (
    plugin({ name: "fitness-app", slug: "fitness-app" })
  );
  assert.equal(typeof next.mods, "object");
  await compileModsAsync(next, { projectRoot, platforms: ["android"] });
  const written = readFileSync(stylesPath, "utf8");
  assert.match(written, /android:enforceNavigationBarContrast/);
  assert.match(written, />false</);
});
