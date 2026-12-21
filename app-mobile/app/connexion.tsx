import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { useRouter } from "expo-router";
import { supabase } from "../src/lib/supabase";
import { useTranslation } from "../src/i18n";

const NAVY = "#17243A";
const GOLD = "#E6B800";

export default function SignInScreen() {
  const router = useRouter();
  const { t, language } = useTranslation();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    const value = identifier.trim();
    if (!value || !password) {
      setError(t("enterCredentials"));
      return;
    }

    setLoading(true);
    setError(null);
    try {
      if (value.includes("@")) {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: value.toLowerCase(),
          password
        });
        if (signInError) throw signInError;
      } else {
        const { data, error: functionError } = await supabase.functions.invoke(
          "rocy-connexion-telephone",
          { body: { telephone: value, password } }
        );
        if (functionError) throw functionError;
        if (!data?.access_token || !data?.refresh_token) {
          throw new Error("La connexion n'a pas pu être établie.");
        }
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: data.access_token,
          refresh_token: data.refresh_token
        });
        if (sessionError) throw sessionError;
      }
      router.replace("/");
    } catch {
      setError(t("genericAuthError"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} accessibilityRole="button">
            <Text style={styles.back}>‹ {t("back")}</Text>
          </Pressable>
          <Text style={styles.brand}>ROCYINTER</Text>
          <Pressable onPress={() => router.push("/langue")} style={styles.languageButton}><Text style={styles.languageButtonText}>{language.toUpperCase()}</Text></Pressable>
        </View>
        <View style={styles.content}>
          <Text style={styles.eyebrow}>BON RETOUR</Text>
          <Text style={styles.title}>{t("signInTitle")}</Text>
          <Text style={styles.subtitle}>
            {t("signInSubtitle")}
          </Text>

          <Text style={styles.label}>{t("emailOrPhone")}</Text>
          <TextInput
            value={identifier}
            onChangeText={setIdentifier}
            placeholder={t("emailOrPhone")}
            placeholderTextColor="#929BA8"
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="default"
            textContentType="username"
            editable={!loading}
          />

          <Text style={styles.label}>{t("password")}</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder={t("password")}
            placeholderTextColor="#929BA8"
            style={styles.input}
            secureTextEntry
            textContentType="password"
            editable={!loading}
            onSubmitEditing={() => void signIn()}
            returnKeyType="go"
          />

          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

          <Pressable
            onPress={() => void signIn()}
            disabled={loading}
            style={({ pressed }) => [
              styles.submit,
              (pressed || loading) && styles.submitPressed
            ]}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.submitText}>{t("signInAction")}</Text>
            )}
          </Pressable>
          <Pressable onPress={() => router.push("/mot-de-passe-oublie")} style={styles.linkButton}>
            <Text style={styles.linkText}>{t("forgotPassword")}</Text>
          </Pressable>
          <Pressable onPress={() => router.push("/inscription")} style={styles.linkButton}>
            <Text style={styles.linkText}>{t("noAccount")} {t("createAccount")}</Text>
          </Pressable>
          <Text style={styles.note}>
            La vérification du compte et les autorisations restent contrôlées par ROCYINTER.
          </Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#FFFFFF" },
  keyboard: { flex: 1 },
  topBar: {
    minHeight: 62, paddingHorizontal: 20, flexDirection: "row",
    alignItems: "center", justifyContent: "space-between",
    borderBottomWidth: 1, borderBottomColor: "#EEF0F3"
  },
  back: { color: NAVY, fontSize: 14, fontWeight: "600" },
  brand: { color: GOLD, fontSize: 19, fontWeight: "900", letterSpacing: 1 },
  languageButton: { borderWidth: 1, borderColor: "#E5E9EF", borderRadius: 10, paddingHorizontal: 9, paddingVertical: 7 },
  languageButtonText: { color: NAVY, fontSize: 10, fontWeight: "800" },
  content: { flex: 1, justifyContent: "center", paddingHorizontal: 24, paddingBottom: 36 },
  eyebrow: { color: "#9A7B00", fontSize: 10, fontWeight: "800", letterSpacing: 1.3 },
  title: { color: NAVY, fontSize: 27, fontWeight: "800", marginTop: 8 },
  subtitle: { color: "#687386", fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 28 },
  label: { color: NAVY, fontSize: 13, fontWeight: "700", marginBottom: 8, marginTop: 16 },
  input: {
    minHeight: 50, borderRadius: 13, borderWidth: 1, borderColor: "#E3E7ED",
    paddingHorizontal: 14, color: NAVY, fontSize: 14, backgroundColor: "#FFFFFF"
  },
  error: { color: "#B42318", fontSize: 12, lineHeight: 18, marginTop: 14 },
  submit: {
    minHeight: 52, backgroundColor: NAVY, borderRadius: 14,
    alignItems: "center", justifyContent: "center", marginTop: 24
  },
  submitPressed: { opacity: 0.78 },
  submitText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  linkButton: { alignItems: "center", paddingVertical: 18 },
  linkText: { color: "#123B5D", fontSize: 12, fontWeight: "700" },
  note: { color: "#7A8493", fontSize: 11, lineHeight: 17, textAlign: "center", marginTop: 2 }
});
