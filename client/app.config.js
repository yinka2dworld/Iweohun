export default {
  expo: {
    name: "Iweohun",
    slug: "iweohun",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/images/logo.png",
    scheme: "iweohun",
    userInterfaceStyle: "automatic",

    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.yourname.iweohun",
      buildNumber: "1",
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
      },
    },

    android: {
      package: "com.yourname.iweohun",
      versionCode: 1,
      adaptiveIcon: {
        foregroundImage: "./assets/images/logo.png",
        backgroundColor: "#ffffff",
      },
      permissions: [],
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
