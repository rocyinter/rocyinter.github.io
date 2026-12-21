import { Stack } from "expo-router";
import { TranslationProvider } from "../src/i18n";
import { AuthProvider } from "../src/lib/auth";

export default function RootLayout() {
  return (
    <TranslationProvider>
      <AuthProvider>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: "#FFFFFF" }
          }}
        />
      </AuthProvider>
    </TranslationProvider>
  );
}
