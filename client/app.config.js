export default {
  expo: {
    name: "Iweohun",
    slug: "iweohun",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/images/logo.png",
    scheme: "iweohun",
    userInterfaceStyle: "automatic",

    plugins: [
      [
        "expo-audio",
        {
          // Keep the playback service/notification alive when the app is
          // minimized (iOS UIBackgroundModes + Android media playback service).
          enableBackgroundPlayback: true,
          // The app only plays audiobooks; it never records audio.
          recordAudioAndroid: false,
          microphonePermission: false,
        },
      ],
      // Stops playback when the app is swiped away from recents or when the
      // media notification is dismissed. See scripts/patch-expo-audio.js.
      "./plugins/withExpoAudioPlayback",
    ],

    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.yourname.iweohun",
      buildNumber: "1",
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        UIBackgroundModes: ["audio"],
      },
    },

    android: {
      package: "com.yourname.iweohun",
      versionCode: 1,
      adaptiveIcon: {
        foregroundImage: "./assets/images/logo.png",
        backgroundColor: "#ffffff",
      },
      permissions: [
        "android.permission.FOREGROUND_SERVICE",
        "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK",
      ],
    },

    extra: {
      API_BASE_URL: process.env.API_BASE_URL,
      eas: {
        projectId: "98768076-0022-444e-bbc9-3493f478cb0f",
      },
    },
    updates: {
      url: "https://u.expo.dev/98768076-0022-444e-bbc9-3493f478cb0f",
    },
    runtimeVersion: {
      policy: "appVersion",
    },

  },
};
