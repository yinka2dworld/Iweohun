# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
# Google Sign-In setup

Google Sign-In uses a native development build (Expo Go cannot load this native
module). Create OAuth 2.0 clients in the same Google Cloud project:

1. Create a **Web application** client and put its ID in `GOOGLE_CLIENT_ID` in
   `client/.env` and `server/.env`.
2. Create an **iOS** client for `com.yinka2Dworld.iweohun` and put its ID in
   `GOOGLE_IOS_CLIENT_ID` in `client/.env`.
3. Create an **Android** client for `com.yinka2Dworld.iweohun`, adding the SHA-1
   fingerprints for each debug/release signing certificate.
4. Build a native app after changing these values (`npx expo prebuild` followed
   by an Android/iOS development build). Do not put `GOOGLE_CLIENT_SECRET` in
   the client; the server only verifies Google ID tokens.
