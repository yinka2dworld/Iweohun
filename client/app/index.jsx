import React, { useEffect } from "react";
import { Image } from "react-native";
import { useRouter } from "expo-router";
import * as SecureStore from "expo-secure-store";
import * as SplashScreen from "expo-splash-screen"; 
import { ThemedView } from "@/components/ThemedView";
import { ThemedText } from "@/components/ThemedText";
import { useThemeColor } from "@/hooks/useThemeColor";
import tw from "twrnc";

// ✅ Keep splash visible until JS is ready
SplashScreen.preventAutoHideAsync();

export default function Home() {
  const router = useRouter();
  const backgroundColor = useThemeColor({}, "background");

  useEffect(() => {
    const navigateBasedOnAuth = async () => {
      const token = await SecureStore.getItemAsync("authToken");
      if (token) {
        router.replace("/(tabs)/main");
      } else {
        router.replace("/auth/login");
      }
    };

    const timer = setTimeout(navigateBasedOnAuth, 2000);

    // ✅ Hide native splash after UI is ready
    SplashScreen.hideAsync();

    return () => clearTimeout(timer);
  }, [router]);

  return (
    <ThemedView
      style={[tw`flex-1 justify-center items-center pt-10`, { backgroundColor }]}
    >
      {/* App Logo */}
      <Image
        source={require("../assets/images/logo.png")}
        style={tw`w-50 h-60`}
        resizeMode="contain"
      />

      {/* Footer Branding */}
      <ThemedText style={tw`pt-30 text-base text-gray-500`}>
        Powered by
      </ThemedText>
      <Image
        source={require("../assets/images/Okinlm.png")}
        style={tw`w-30 h-30 pt-2`}
        resizeMode="contain"
      />
    </ThemedView>
  );
}
