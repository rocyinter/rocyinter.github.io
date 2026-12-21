import { Stack } from "expo-router";
import { TranslationProvider } from "../src/i18n";
import { AuthProvider } from "../src/lib/auth";
import { CurrencyProvider } from "../src/lib/currency";

export default function RootLayout() {
  return (
    <TranslationProvider>
      <CurrencyProvider>
      <AuthProvider>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: "#FFFFFF" }
          }}
        />
      </AuthProvider>
      </CurrencyProvider>
    </TranslationProvider>
  );
}
