const { withAndroidStyles, AndroidConfig } = require("@expo/config-plugins");

const CONTRAST = "android:enforceNavigationBarContrast";

function disableNavigationBarContrast(styles) {
  return AndroidConfig.Styles.assignStylesValue(styles, {
    add: true,
    parent: AndroidConfig.Styles.getAppThemeGroup(),
    name: CONTRAST,
    value: "false",
  });
}

function withNavigationContrast(config) {
  return withAndroidStyles(config, (config) => {
    config.modResults = disableNavigationBarContrast(config.modResults);
    return config;
  });
}

withNavigationContrast.disableNavigationBarContrast =
  disableNavigationBarContrast;
module.exports = withNavigationContrast;
