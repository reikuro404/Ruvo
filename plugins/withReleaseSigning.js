
// Adds a "release" signing config to android/app/build.gradle.
// It reads these Gradle properties (put them in ~/.gradle/gradle.properties or android/gradle.properties):
//   RUVO_STORE_FILE=/absolute/path/to/ruvo-release.keystore
//   RUVO_STORE_PASSWORD=...
//   RUVO_KEY_ALIAS=ruvo
//   RUVO_KEY_PASSWORD=...
// If they are missing, release builds fall back to the debug key (still installable, just not your own key).
const { withAppBuildGradle } = require('@expo/config-plugins');

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents;
    if (g.includes('RUVO_STORE_FILE')) return cfg;
    g = g.replace(
      /signingConfigs\s*\{\s*\n\s*debug\s*\{/,
      (m) => `signingConfigs {
        release {
            if (project.hasProperty('RUVO_STORE_FILE')) {
                storeFile file(RUVO_STORE_FILE)
                storePassword RUVO_STORE_PASSWORD
                keyAlias RUVO_KEY_ALIAS
                keyPassword RUVO_KEY_PASSWORD
            }
        }
        debug {`
    );
    g = g.replace(
      /(release\s*\{[^}]*?)signingConfig signingConfigs\.debug/s,
      `$1signingConfig project.hasProperty('RUVO_STORE_FILE') ? signingConfigs.release : signingConfigs.debug`
    );
    // Inject arm64-v8a abiFilter to exclude x86, x86_64, and armeabi-v7a from final APK
    if (!g.includes('abiFilters "arm64-v8a"')) {
      g = g.replace(
        /defaultConfig\s*\{/,
        `defaultConfig {\n        ndk {\n            abiFilters "arm64-v8a"\n        }`
      );
    }
    cfg.modResults.contents = g;
    return cfg;
  });
};
