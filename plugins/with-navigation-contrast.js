const { withAndroidStyles, AndroidConfig } = require("@expo/config-plugins");

const CONTRAST = "android:enforceNavigationBarContrast";

/** @param {import("@expo/config-plugins").AndroidConfig.Resources.ResourceXML} styles */
function disableNavigationBarContrast(styles) {
  return AndroidConfig.Styles.assignStylesValue(styles, {
    add: true,
    parent: AndroidConfig.Styles.getAppThemeGroup(),
    name: CONTRAST,
    value: "false",
  });
}

/** @param {import("@expo/config-plugins").ExportedConfig} config */
function withNavigationContrast(config) {
  return withAndroidStyles(config, (config) => {
    config.modResults = disableNavigationBarContrast(config.modResults);
    return config;
  });
}

withNavigationContrast.disableNavigationBarContrast =
  disableNavigationBarContrast;
module.exports = withNavigationContrast;
