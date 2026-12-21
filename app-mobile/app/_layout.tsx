import { Stack } from "expo-router";
import { TranslationProvider } from "../src/i18n";

export default function RootLayout() {
  return (
    <TranslationProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: "#FFFFFF" }
        }}
      />
    </TranslationProvider>
  );
}
