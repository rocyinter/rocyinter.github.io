import { StatusBar } from "expo-status-bar";
import { SafeAreaView, StyleSheet, Text, View } from "react-native";

export default function App() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <View style={styles.container}>
        <Text style={styles.brand}>ROCYINTER</Text>
        <Text style={styles.title}>Le commerce, sans frontières.</Text>
        <Text style={styles.subtitle}>
          Votre marketplace internationale arrive bientôt.
        </Text>
        <Text style={styles.caption}>Application mobile native · Android et iOS</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#FFFFFF" },
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28
  },
  brand: {
    color: "#E6B800",
    fontSize: 30,
    fontWeight: "800",
    letterSpacing: 1.5
  },
  title: {
    color: "#17243A",
    fontSize: 22,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 24
  },
  subtitle: {
    color: "#5E6878",
    fontSize: 15,
    textAlign: "center",
    marginTop: 12,
    lineHeight: 23
  },
  caption: {
    color: "#8A93A1",
    fontSize: 12,
    marginTop: 40
  }
});