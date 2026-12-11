import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import AsyncStorage from '@react-native-async-storage/async-storage';

const AudioContext = createContext();

const PERSIST_KEY = 'audio_state_v1';
const PENDING_DOWNLOADS_KEY = 'audio_pending_downloads_v1';
const DOWNLOADS_DIR = FileSystem.documentDirectory + 'downloads/';
const BACKGROUND_TASK_NAME = 'AUDIO_DOWNLOAD_TASK_V1';
const IS_EXPO_GO = Constants.appOwnership === 'expo';
const PLAYER_LOAD_TIMEOUT_MS = 20000;
// Writing the persisted position on every 500ms status tick is wasteful, so
// writes are throttled to at most once every few seconds.
const PERSIST_THROTTLE_MS = 3000;
const LOCK_SCREEN_OPTIONS = {
  showSeekBackward: true,
  showSeekForward: true,
  seekBackwardIntervalSeconds: 10,
  seekForwardIntervalSeconds: 10,
};

if (__DEV__ && IS_EXPO_GO) {
  console.warn(
    'Background playback and lock-screen controls require a development build; Expo Go does not include this app audio service.'
  );
}

// A single native player is shared by the whole app. Keeping the reference at
// module scope prevents a second player from surviving a Fast Refresh or a
// provider remount and continuing to play underneath the new one.
let activePlayer = null;

const teardownPlayer = (player) => {
  if (!player) return;

  // expo-audio's remove() only unregisters the player; it does not always stop
  // playback on its own. Pause first so nothing can keep playing in the
  // background after the player has been released.
  try {
    player.pause();
  } catch (error) {
    console.warn('Error pausing audio player', error);
  }
  try {
    player.clearLockScreenControls();
  } catch (error) {
    console.warn('Error clearing audio lock screen controls', error);
  }
  try {
    player.remove();
  } catch (error) {
    console.warn('Error releasing audio player', error);
  }
};

// helper
const ensureDownloadsDir = async () => {
  try {
    const info = await FileSystem.getInfoAsync(DOWNLOADS_DIR);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(DOWNLOADS_DIR, { intermediates: true });
    }
  } catch (e) {
    console.warn('ensureDownloadsDir error', e);
  }
};

// background task
if (!TaskManager.isTaskDefined(BACKGROUND_TASK_NAME)) {
  TaskManager.defineTask(BACKGROUND_TASK_NAME, async () => {
    try {
      const raw = await AsyncStorage.getItem(PENDING_DOWNLOADS_KEY);
      const pending = raw ? JSON.parse(raw) : [];
      for (const item of pending) {
        if (!item.localUri && item.remoteUri) {
          try {
            await ensureDownloadsDir();
            const filename = `${Date.now()}_${encodeURIComponent(item.remoteUri).slice(-60)}`;
            const dest = DOWNLOADS_DIR + filename;
            const res = await FileSystem.downloadAsync(item.remoteUri, dest);
            item.localUri = res?.uri;
          } catch (e) {
            console.warn('Background download failed for', item.remoteUri, e);
          }
        }
      }
      await AsyncStorage.setItem(PENDING_DOWNLOADS_KEY, JSON.stringify(pending));
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch (err) {
      console.warn('BG task error', err);
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

export const AudioProvider = ({ children }) => {
  const playerRef = useRef(null);
  const statusSubRef = useRef(null);
  const pendingSeekRef = useRef(null);
  const loadingTimeoutRef = useRef(null);
  const persistTimerRef = useRef(null);
  const lastPersistRef = useRef(0);
  const loadedRef = useRef(false);
  const sourceRef = useRef(null);
  const lockScreenActiveRef = useRef(false);
  const audioDetailsRef = useRef(null);
  const downloadStateRef = useRef(null);
  const isPlayingRef = useRef(false);
  const positionRef = useRef(0);
  const playbackRateRef = useRef(1);
  const lastSnapshotRef = useRef({
    audioDetails: undefined,
    isPlaying: undefined,
    playbackRate: undefined,
    downloadState: undefined,
  });

  const [audioDetails, setAudioDetails] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [positionMillis, setPositionMillis] = useState(0);
  const [durationMillis, setDurationMillis] = useState(1);
  const [loading, setLoading] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [downloadState, setDownloadState] = useState(null);
  const [isRestored, setIsRestored] = useState(false);

  // Keep refs in sync with state so callbacks always use current values
  // without being recreated (and without stale closures).
  useEffect(() => {
    audioDetailsRef.current = audioDetails;
  }, [audioDetails]);

  useEffect(() => {
    downloadStateRef.current = downloadState;
  }, [downloadState]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  // init audio mode
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
          shouldPlayInBackground: true,
          interruptionMode: 'doNotMix',
          shouldRouteThroughEarpiece: false,
        });

        await ensureDownloadsDir();

        const raw = await AsyncStorage.getItem(PERSIST_KEY);
        // If the user already picked a chapter while storage was loading, do
        // not let the old snapshot overwrite the active track.
        if (raw && !cancelled && !audioDetailsRef.current) {
          const parsed = JSON.parse(raw);
          const restoredDetails = parsed?.audioDetails;

          if (restoredDetails?.audioUrl) {
            const restoredPosition = Math.max(0, Number(parsed.positionMillis) || 0);
            const restoredRate = Number(parsed.playbackRate) || 1.0;
            let restoredDownload = parsed.downloadState || null;

            // An interrupted download should not be restored as if it were
            // still in progress.
            if (restoredDownload?.status === 'downloading') {
              restoredDownload = {
                ...restoredDownload,
                status: 'pending',
                localUri: restoredDownload.localUri || null,
              };
            }

            audioDetailsRef.current = restoredDetails;
            positionRef.current = restoredPosition;
            playbackRateRef.current = restoredRate;
            downloadStateRef.current = restoredDownload;
            isPlayingRef.current = false;

            setAudioDetails(restoredDetails);
            setPositionMillis(restoredPosition);
            setPlaybackRate(restoredRate);
            setDownloadState(restoredDownload);
            // Never start audio automatically after a cold start. The user
            // resumes from the mini player when they are ready.
            setIsPlaying(false);
            setLoading(false);
          }
        }
      } catch (e) {
        console.warn('Audio init error', e);
      } finally {
        if (!cancelled) {
          setIsRestored(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // persist state (throttled so playback progress does not hammer storage)
  useEffect(() => {
    if (!isRestored) return undefined;

    const snapshot = {
      audioDetails,
      positionMillis,
      isPlaying,
      playbackRate,
      downloadState,
    };

    if (persistTimerRef.current) {
      clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }

    // Track/state changes are persisted right away; only playback progress is
    // throttled so that resuming after an app restart is still accurate.
    const previous = lastSnapshotRef.current;
    const isImportantChange =
      previous.audioDetails !== audioDetails ||
      previous.isPlaying !== isPlaying ||
      previous.playbackRate !== playbackRate ||
      previous.downloadState !== downloadState;

    const elapsed = Date.now() - lastPersistRef.current;
    const delay = isImportantChange ? 0 : Math.max(0, PERSIST_THROTTLE_MS - elapsed);

    persistTimerRef.current = setTimeout(() => {
      persistTimerRef.current = null;
      lastPersistRef.current = Date.now();
      lastSnapshotRef.current = { audioDetails, isPlaying, playbackRate, downloadState };
      AsyncStorage.setItem(PERSIST_KEY, JSON.stringify(snapshot)).catch((e) => {
        console.warn('Persist error', e);
      });
    }, delay);

    return () => {
      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
    };
  }, [audioDetails, positionMillis, isPlaying, playbackRate, downloadState, isRestored]);

  // background task registration
  useEffect(() => {
    (async () => {
      try {
        const status = await BackgroundTask.getStatusAsync();
        if (status === BackgroundTask.BackgroundTaskStatus.Available) {
          await BackgroundTask.registerTaskAsync(BACKGROUND_TASK_NAME, {
            minimumInterval: 30,
          });
        }
      } catch (e) {
        console.warn('Background task register failed', e);
      }
    })();
  }, []);

  const clearLoadingTimeout = useCallback(() => {
    if (loadingTimeoutRef.current) {
      clearTimeout(loadingTimeoutRef.current);
      loadingTimeoutRef.current = null;
    }
  }, []);

  /**
   * Fully tears down the active player. The provider only ever owns one player
   * at a time; switching chapters reuses it, so this is only used when the
   * audiobook player is explicitly closed or the provider unmounts.
   */
  const releasePlayer = useCallback(() => {
    clearLoadingTimeout();

    if (statusSubRef.current) {
      try {
        statusSubRef.current.remove();
      } catch (error) {
        console.warn('Error removing playback listener', error);
      }
      statusSubRef.current = null;
    }

    const player = playerRef.current;
    playerRef.current = null;
    sourceRef.current = null;
    loadedRef.current = false;
    lockScreenActiveRef.current = false;
    pendingSeekRef.current = null;

    if (player && activePlayer === player) {
      activePlayer = null;
    }

    teardownPlayer(player);
  }, [clearLoadingTimeout]);

  // Stop playback when the provider itself goes away (app reload, navigation
  // reset, etc.) instead of leaving an orphaned native player behind.
  useEffect(() => () => releasePlayer(), [releasePlayer]);

  // playback status handler
  const onPlaybackStatus = useCallback(
    (status) => {
      if (!status) return;

      if (status.error) {
        clearLoadingTimeout();
        loadedRef.current = false;
        setLoading(false);
        setIsPlaying(false);
        isPlayingRef.current = false;
        return;
      }

      if (!status.isLoaded) {
        return;
      }

      clearLoadingTimeout();
      loadedRef.current = true;
      setLoading(false);

      const duration = Number(status.duration) || 0;
      setDurationMillis(duration > 0 ? duration * 1000 : 1);

      // Apply a restored/pending seek once the player has actually loaded.
      // A status event from the previous source can still arrive after
      // replace() was called. Only apply the seek once the new source has
      // reported a near-zero position (or after a grace period), otherwise
      // the old source's position would consume the pending seek.
      if (pendingSeekRef.current != null) {
        const { target, at } = pendingSeekRef.current;
        const current = Math.max(0, (Number(status.currentTime) || 0) * 1000);
        const graceExpired = Date.now() - at > 3000;
        if (target > 0 && (current < 2000 || graceExpired)) {
          pendingSeekRef.current = null;
          positionRef.current = target;
          setPositionMillis(target);
          playerRef.current?.seekTo(target / 1000).catch(() => {});
          return;
        }
      }

      const position = Math.max(0, (Number(status.currentTime) || 0) * 1000);
      positionRef.current = position;
      setPositionMillis(position);
      const playing = Boolean(status.playing);
      isPlayingRef.current = playing;
      setIsPlaying(playing);

      if (status.didJustFinish) {
        isPlayingRef.current = false;
        positionRef.current = 0;
        setIsPlaying(false);
        setPositionMillis(0);
        setLoading(false);
        playerRef.current?.seekTo(0).catch(() => {});
      }
    },
    [clearLoadingTimeout]
  );

  const createManagedPlayer = useCallback(() => {
    if (playerRef.current) return playerRef.current;

    // Defensive: release any player left behind by a previous provider
    // instance before creating the one this provider will own.
    if (activePlayer) {
      teardownPlayer(activePlayer);
      activePlayer = null;
    }

    const player = createAudioPlayer(null, { updateInterval: 500 });
    activePlayer = player;
    playerRef.current = player;
    loadedRef.current = false;
    lockScreenActiveRef.current = false;

    statusSubRef.current = player.addListener('playbackStatusUpdate', (status) => {
      // Ignore late events from a player that has already been replaced.
      if (playerRef.current !== player) return;
      onPlaybackStatus(status);
    });

    return player;
  }, [onPlaybackStatus]);

  // The source currently selected for playback. A downloaded copy is only used
  // when it belongs to the track that is actually loaded (a stale download from
  // a previously played chapter must never be used).
  const resolveSource = useCallback((details) => {
    const remoteUri = details?.audioUrl || null;
    if (!remoteUri) return null;

    const local = downloadStateRef.current;
    if (
      local &&
      local.status === 'done' &&
      local.remoteUri === remoteUri &&
      local.localUri
    ) {
      return local.localUri;
    }
    return remoteUri;
  }, []);

  const updateLockScreen = useCallback((player, details) => {
    if (IS_EXPO_GO || !player) return;

    const metadata = {
      title: details?.chapterTitle || 'Audiobook',
      artist: details?.book?.bookAuthor || 'Iweohun',
      albumTitle: details?.book?.bookName || '',
      artworkUrl: details?.book?.bookCover || undefined,
    };

    try {
      if (lockScreenActiveRef.current) {
        player.updateLockScreenMetadata(metadata);
      } else {
        player.setActiveForLockScreen(true, metadata, LOCK_SCREEN_OPTIONS);
        lockScreenActiveRef.current = true;
      }
    } catch (error) {
      console.warn('Unable to activate audio lock screen controls', error);
    }
  }, []);

  const loadTrack = useCallback(
    (details, { positionMs = 0, autoPlay = true } = {}) => {
      const sourceUri = resolveSource(details);
      if (!sourceUri) {
        setLoading(false);
        setIsPlaying(false);
        isPlayingRef.current = false;
        return;
      }

      const player = createManagedPlayer();
      const startAt = Math.max(0, Number(positionMs) || 0);
      const rate = playbackRateRef.current;

      clearLoadingTimeout();
      pendingSeekRef.current = startAt > 0 ? { target: startAt, at: Date.now() } : null;
      loadedRef.current = false;
      sourceRef.current = sourceUri;
      setLoading(true);

      // Never leave the UI stuck on a spinner if the source fails to load.
      loadingTimeoutRef.current = setTimeout(() => {
        loadingTimeoutRef.current = null;
        setLoading(false);
      }, PLAYER_LOAD_TIMEOUT_MS);

      try {
        // This provider has exactly one player, so pausing and replacing its
        // source is what guarantees a newly selected audiobook is the only
        // thing playing.
        player.pause();
        player.replace({ uri: sourceUri });

        if (rate !== 1.0) {
          player.setPlaybackRate(rate);
        }

        updateLockScreen(player, details);

        if (autoPlay) {
          player.play();
          isPlayingRef.current = true;
          setIsPlaying(true);
        } else {
          isPlayingRef.current = false;
          setIsPlaying(false);
        }
      } catch (err) {
        console.warn('Error loading audio', err);
        releasePlayer();
        setLoading(false);
        setIsPlaying(false);
        isPlayingRef.current = false;
      }
    },
    [clearLoadingTimeout, createManagedPlayer, releasePlayer, resolveSource, updateLockScreen]
  );

  // actions
  const playChapter = useCallback(
    async ({ audioUrl, chapterTitle, book } = {}) => {
      if (!audioUrl) {
        console.warn('playChapter called without an audio url');
        return;
      }

      try {
        const details = { audioUrl, chapterTitle, book };
        const current = audioDetailsRef.current;
        const currentBookId = current?.book?._id;
        const selectedBookId = book?._id;
        const isSameBook =
          currentBookId && selectedBookId
            ? String(currentBookId) === String(selectedBookId)
            : current?.book === book;
        const isSameTrack =
          current?.audioUrl === audioUrl &&
          current?.chapterTitle === chapterTitle &&
          isSameBook;

        if (isSameTrack) {
          const player = playerRef.current;
          const sourceUri = resolveSource(details);

          if (player && sourceRef.current === sourceUri) {
            // Tapping the chapter that is already selected toggles it, which
            // matches the normal mini-player behaviour.
            if (isPlayingRef.current) {
              player.pause();
              isPlayingRef.current = false;
              setIsPlaying(false);
            } else {
              player.play();
              isPlayingRef.current = true;
              setIsPlaying(true);
            }
            return;
          }

          // Restored track (or a newly downloaded copy): load and play from
          // the last known position.
          loadTrack(details, { positionMs: positionRef.current, autoPlay: true });
          return;
        }

        // Stop the previous chapter immediately. The old player is never
        // reused for the new chapter, so it cannot keep playing underneath it.
        if (playerRef.current) {
          try {
            playerRef.current.pause();
          } catch (error) {
            console.warn('Error pausing previous audio', error);
          }
        }

        isPlayingRef.current = true;
        positionRef.current = 0;
        audioDetailsRef.current = details;

        setAudioDetails(details);
        setDownloadState((prev) =>
          prev && prev.remoteUri === audioUrl ? prev : null
        );
        setPositionMillis(0);
        setDurationMillis(1);
        setLoading(true);
        setIsPlaying(true);

        loadTrack(details, { positionMs: 0, autoPlay: true });
      } catch (e) {
        console.warn('playChapter error', e);
        setLoading(false);
        setIsPlaying(false);
        isPlayingRef.current = false;
      }
    },
    [loadTrack, resolveSource]
  );

  const pause = useCallback(async () => {
    try {
      if (playerRef.current) {
        playerRef.current.pause();
      }
      isPlayingRef.current = false;
      setIsPlaying(false);
    } catch (e) {
      console.warn('pause error', e);
    }
  }, []);

  const resume = useCallback(async () => {
    const details = audioDetailsRef.current;
    if (!details?.audioUrl) return;

    try {
      const sourceUri = resolveSource(details);
      const player = playerRef.current;

      if (!player || sourceRef.current !== sourceUri) {
        loadTrack(details, { positionMs: positionRef.current, autoPlay: true });
        return;
      }

      player.play();
      isPlayingRef.current = true;
      setIsPlaying(true);
    } catch (e) {
      console.warn('resume error', e);
    }
  }, [loadTrack, resolveSource]);

  const stopAndUnload = useCallback(async () => {
    try {
      releasePlayer();
      audioDetailsRef.current = null;
      positionRef.current = 0;
      isPlayingRef.current = false;
      setAudioDetails(null);
      setDownloadState(null);
      setIsPlaying(false);
      setLoading(false);
      setPositionMillis(0);
      setDurationMillis(1);
      await AsyncStorage.removeItem(PERSIST_KEY);
    } catch (e) {
      console.warn('stopAndUnload error', e);
    }
  }, [releasePlayer]);

  const seekTo = useCallback(async (ms) => {
    const target = Math.max(0, Number(ms) || 0);
    positionRef.current = target;
    setPositionMillis(target);

    const player = playerRef.current;
    if (!player || !loadedRef.current) {
      pendingSeekRef.current = { target, at: Date.now() };
      return;
    }

    try {
      await player.seekTo(target / 1000);
    } catch (e) {
      console.warn('seek error', e);
      pendingSeekRef.current = { target, at: Date.now() };
    }
  }, []);

  const setRate = useCallback(async (rate) => {
    const nextRate = Number(rate) || 1.0;
    playbackRateRef.current = nextRate;
    setPlaybackRate(nextRate);

    try {
      if (playerRef.current) {
        playerRef.current.setPlaybackRate(nextRate);
      }
    } catch (e) {
      console.warn('setRate error', e);
    }
  }, []);

  const downloadCurrent = useCallback(async (remoteUri) => {
    try {
      if (!remoteUri) return { success: false };
      setDownloadState({ status: 'downloading', remoteUri, localUri: null });
      await ensureDownloadsDir();
      const filename = `${Date.now()}_${encodeURIComponent(remoteUri).slice(-60)}`;
      const dest = DOWNLOADS_DIR + filename;

      const res = await FileSystem.downloadAsync(remoteUri, dest);
      if (res?.uri) {
        const localUri = res.uri;
        setDownloadState({ status: 'done', remoteUri, localUri });

        let pendingRaw = await AsyncStorage.getItem(PENDING_DOWNLOADS_KEY);
        let pending = pendingRaw ? JSON.parse(pendingRaw) : [];
        pending = pending.filter((p) => p.remoteUri !== remoteUri);
        await AsyncStorage.setItem(PENDING_DOWNLOADS_KEY, JSON.stringify(pending));
        return { success: true, localUri };
      }
      throw new Error('No uri from download');
    } catch (err) {
      console.warn('download error', err);
      try {
        let pendingRaw = await AsyncStorage.getItem(PENDING_DOWNLOADS_KEY);
        let pending = pendingRaw ? JSON.parse(pendingRaw) : [];
        pending.push({ remoteUri, localUri: null, createdAt: Date.now() });
        await AsyncStorage.setItem(PENDING_DOWNLOADS_KEY, JSON.stringify(pending));
        setDownloadState({ status: 'pending', remoteUri, localUri: null });
      } catch (e) {
        console.warn('failed adding pending download', e);
      }
      return { success: false };
    }
  }, []);

  const value = {
    audioDetails,
    isPlaying,
    loading,
    positionMillis,
    durationMillis,
    playbackRate,
    downloadState,
    playChapter,
    pause,
    resume,
    stopAndUnload,
    seekTo,
    setRate,
    downloadCurrent,
  };

  return <AudioContext.Provider value={value}>{children}</AudioContext.Provider>;
};

export const useAudio = () => useContext(AudioContext);
export default AudioContext;
