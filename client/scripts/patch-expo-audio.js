#!/usr/bin/env node
/**
 * Patches expo-audio's Android playback service so the audiobook behaves like a
 * standard media app:
 *
 * 1. Playback stops when the app is dismissed from the recents screen.
 * 2. Playback stops when the media notification/controls are dismissed.
 * 3. A newly activated lock-screen player pauses the previous one, so two
 *    audiobooks can never play over each other.
 *
 * Why this is needed:
 * expo-audio's `AudioControlsService` extends Media3's `MediaSessionService`.
 * Media3's default `onTaskRemoved` keeps playback running while the service is
 * in the foreground, so swiping the app away leaves the audiobook playing.
 *
 * Background playback while the app is merely minimized is unaffected.
 *
 * The file is patched from `postinstall` and from the local config plugin
 * (`plugins/withExpoAudioPlayback.js`) so the change survives reinstalls and
 * EAS/prebuild builds. It is idempotent and fails soft: if expo-audio changes
 * shape, install/build still succeeds and a warning is printed.
 */
const fs = require('fs');
const path = require('path');

const SERVICE_RELATIVE_PATH = path.join(
  'android',
  'src',
  'main',
  'java',
  'expo',
  'modules',
  'audio',
  'service',
  'AudioControlsService.kt'
);

const STOP_HELPER_MARKER = 'Iweohun: shared playback shutdown helper';
const TASK_REMOVED_MARKER = 'Iweohun: stop playback when the app task is removed';
const DELETE_INTENT_MARKER = 'Iweohun: stop playback when the media controls are dismissed';
const SINGLE_PLAYER_MARKER = 'Iweohun: only one lock-screen player can play at a time';

const STOP_HELPER = `  // ${STOP_HELPER_MARKER}
  private fun stopPlaybackAndSelf() {
    currentPlayable?.player?.pause()
    try {
      pauseAllPlayersAndStopSelf()
    } catch (error: Exception) {
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
    }
  }

`;

const TASK_REMOVED_OVERRIDE = `  // ${TASK_REMOVED_MARKER}
  // Media3's default keeps playing while the foreground service is active, so
  // audio survives the app being swiped away from recents. Pause explicitly
  // and stop the service instead.
  override fun onTaskRemoved(rootIntent: Intent?) {
    stopPlaybackAndSelf()
  }

`;

function resolveExpoAudioServicePath(projectRoot = process.cwd()) {
  try {
    const packageJsonPath = require.resolve('expo-audio/package.json', {
      paths: [projectRoot],
    });
    return path.join(path.dirname(packageJsonPath), SERVICE_RELATIVE_PATH);
  } catch {
    return path.join(projectRoot, 'node_modules', 'expo-audio', SERVICE_RELATIVE_PATH);
  }
}

const REQUIRED_MARKERS = [
  STOP_HELPER_MARKER,
  TASK_REMOVED_MARKER,
  DELETE_INTENT_MARKER,
  SINGLE_PLAYER_MARKER,
];

function isFullyPatched(source) {
  return (
    REQUIRED_MARKERS.every((marker) => source.includes(marker)) &&
    source.includes('const val ACTION_STOP') &&
    source.includes('setDeleteIntent') &&
    source.includes('if (intent?.action == ACTION_STOP)') &&
    source.includes('ACTION_STOP -> stopPlaybackAndSelf()')
  );
}

function insertBefore(source, anchor, snippet) {
  const index = source.indexOf(anchor);
  if (index === -1) return null;
  return source.slice(0, index) + snippet + source.slice(index);
}

function patchAudioControlsService(source) {
  let patched = source;

  // Add the STOP action used by the notification's delete intent.
  if (!patched.includes('const val ACTION_STOP')) {
    const anchor =
      '    const val ACTION_SEEK_FORWARD = "expo.modules.audio.action.SEEK_FORWARD"';
    if (patched.includes(anchor)) {
      patched = patched.replace(
        anchor,
        `    // ${DELETE_INTENT_MARKER}\n` +
          '    const val ACTION_STOP = "expo.modules.audio.action.STOP"\n' +
          anchor
      );
    }
  }

  // Shared helper used by onTaskRemoved and the notification stop action.
  if (!patched.includes(STOP_HELPER_MARKER)) {
    const withHelper = insertBefore(
      patched,
      '  override fun onDestroy() {',
      STOP_HELPER
    );
    if (withHelper) {
      patched = withHelper;
    }
  }

  // Stop when the user dismisses the media notification/controls.
  if (!patched.includes('setDeleteIntent')) {
    patched = patched.replace(
      '      .setContentIntent(buildContentIntent())\n      .setAutoCancel(false)',
      '      .setContentIntent(buildContentIntent())\n' +
        `      // ${DELETE_INTENT_MARKER}\n` +
        '      .setDeleteIntent(buildActionPendingIntent(ACTION_STOP))\n' +
        '      .setAutoCancel(false)'
    );
  }

  // Handle the STOP action when it arrives through the service.
  if (!patched.includes('ACTION_STOP -> stopPlaybackAndSelf()')) {
    patched = patched.replace(
      '        ACTION_SEEK_FORWARD -> seekForward()',
      '        ACTION_STOP -> stopPlaybackAndSelf()\n\n' +
        '        ACTION_SEEK_FORWARD -> seekForward()'
    );
  }

  // A dismiss action should not briefly bring the notification back.
  if (!patched.includes('if (intent?.action == ACTION_STOP)')) {
    patched = patched.replace(
      '  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {\n' +
        '    ensureForegroundNotification()',
      '  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {\n' +
        '    if (intent?.action == ACTION_STOP) {\n' +
        '      stopPlaybackAndSelf()\n' +
        '      return START_NOT_STICKY\n' +
        '    }\n' +
        '    ensureForegroundNotification()'
    );
  }

  // Stop the app when the user swipes it away from recents.
  if (!patched.includes('override fun onTaskRemoved')) {
    const withTaskRemoved = insertBefore(
      patched,
      '  override fun onDestroy() {',
      TASK_REMOVED_OVERRIDE
    );
    if (withTaskRemoved) {
      patched = withTaskRemoved;
    }
  }

  // Defensive single-playback guarantee at the native layer: activating a new
  // lock-screen playable pauses whichever one was active before it.
  if (!patched.includes(SINGLE_PLAYER_MARKER)) {
    patched = patched.replace(
      '    removePlayerListener()\n' +
        '    currentPlayable?.isActiveForLockScreen = false\n' +
        '    hideNotification()',
      '    removePlayerListener()\n' +
        `    // ${SINGLE_PLAYER_MARKER}\n` +
        '    if (currentPlayable !== playable) {\n' +
        '      currentPlayable?.player?.pause()\n' +
        '    }\n' +
        '    currentPlayable?.isActiveForLockScreen = false\n' +
        '    hideNotification()'
    );
  }

  return patched;
}

function patchExpoAudioService({
  projectRoot = process.cwd(),
  silent = false,
  servicePath: explicitServicePath = null,
} = {}) {
  const servicePath =
    explicitServicePath || resolveExpoAudioServicePath(projectRoot);

  if (!fs.existsSync(servicePath)) {
    if (!silent) {
      console.warn('[patch-expo-audio] AudioControlsService.kt not found; skipping.');
    }
    return false;
  }

  const source = fs.readFileSync(servicePath, 'utf8');

  // Nothing to do only when every safeguard is already present.
  if (isFullyPatched(source)) {
    return false;
  }

  // Each individual patch is idempotent, so running the whole set is safe even
  // when a previous version of this script already touched the file. Doing it
  // this way also lets a newer script add safeguards that an older run missed.
  const patched = patchAudioControlsService(source);
  if (patched === source) {
    if (!silent) {
      console.warn(
        '[patch-expo-audio] Could not find the expected expo-audio service anchors. ' +
          'The installed expo-audio version may have changed; skipping.'
      );
    }
    return false;
  }

  fs.writeFileSync(servicePath, patched);
  if (!silent) {
    console.log(
      '[patch-expo-audio] Audio now stops when the app is removed from recents ' +
        'or the media notification is dismissed.'
    );
  }
  return true;
}

module.exports = {
  patchAudioControlsService,
  patchExpoAudioService,
  resolveExpoAudioServicePath,
};

if (require.main === module) {
  patchExpoAudioService();
}
