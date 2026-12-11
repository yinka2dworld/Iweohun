const { withDangerousMod } = require('expo/config-plugins');

const { patchExpoAudioService } = require('../scripts/patch-expo-audio');

/**
 * Applies the local expo-audio Android patch during prebuild.
 *
 * `postinstall` also patches the installed package, but config plugins run
 * during every prebuild (including EAS builds) and make the change reliable
 * even when scripts are skipped or node_modules is restored from a cache.
 */
module.exports = function withExpoAudioPlayback(config) {
  return withDangerousMod(config, [
    'android',
    async (config) => {
      patchExpoAudioService({
        projectRoot: config.modRequest.projectRoot,
        silent: true,
      });
      return config;
    },
  ]);
};
