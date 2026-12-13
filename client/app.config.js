const googleIosClientId = process.env.GOOGLE_IOS_CLIENT_ID || "";
const googleIosUrlScheme = googleIosClientId.endsWith(".apps.googleusercontent.com")
  ? `com.googleusercontent.apps.${googleIosClientId.replace(".apps.googleusercontent.com", "")}`
  : null;

export default {
  expo: {
    name: "Iweohun",
    slug: "iweohun",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/images/logo.png",
    scheme: "iweohun",
    userInterfaceStyle: "automatic",

    web: {
      favicon: "./assets/images/favicon.png",
    },

    plugins: [
      ...(googleIosUrlScheme
        ? [[
        "@react-native-google-signin/google-signin",
        {
          // The native plugin requires the reversed iOS client ID URL scheme.
          iosUrlScheme: googleIosUrlScheme,
        },
      ]]
        : []),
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
      bundleIdentifier: "com.yinka2Dworld.iweohun",
      buildNumber: "1",
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        UIBackgroundModes: ["audio"],
      },
    },

    android: {
      package: "com.yinka2Dworld.iweohun",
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
      googleWebClientId: process.env.GOOGLE_CLIENT_ID,
      googleIosClientId,
      eas: {
        projectId: "71d5ec1a-678c-4608-88f3-f208907b27aa",
      },
    },
    updates: {
      url: "https://u.expo.dev/71d5ec1a-678c-4608-88f3-f208907b27aa",
    },
    runtimeVersion: {
      policy: "appVersion",
    },

  },
};
